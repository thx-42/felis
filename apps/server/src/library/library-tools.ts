import { type Locale, notePathSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { isOwnPrivateThread, seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { searchNotes } from "./library-index.ts";
import { appendNote, listNotes, readNote, writeNote } from "./library-store.ts";
import type { LibraryTarget } from "./note-file.ts";
import { trashNote } from "./trash.ts";

export const libraryToolNames = [
  "search_library",
  "read_note",
  "write_note",
  "delete_note",
];

const librarySpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const path = notePathSchema.describe(say("runs:tools.notePath"));
  return {
    search_library: {
      description: say("runs:tools.searchLibrary"),
      inputSchema: z.object({
        query: z.string().max(200).describe(say("runs:tools.libraryQuery")),
      }),
    },
    read_note: {
      description: say("runs:tools.readNote"),
      inputSchema: z.object({ path }),
    },
    write_note: {
      description: say("runs:tools.writeNote"),
      inputSchema: z.object({
        path,
        content: z.string().max(100_000),
        mode: z
          .enum(["replace", "append"])
          .default("replace")
          .describe(say("runs:tools.noteMode")),
      }),
    },
    delete_note: {
      description: say("runs:tools.deleteNote"),
      inputSchema: z.object({ path }),
    },
  };
});

export function libraryToolSpecs(locale: Locale) {
  return librarySpecs[locale];
}

type Where = {
  db: Database;
  dataDir?: string | undefined;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };
type Ready = Where & { dataDir: string; locale: Locale; target: LibraryTarget };

/**
 * In its private conversation, a personal agent uses its own library (D-285);
 * in any workspace room, it uses only that workspace's library.
 */
export function libraryTargetOf(where: {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
}): LibraryTarget {
  if (!where.threadId || !isOwnPrivateThread(where.db, where.threadId)) {
    return where.workspaceId;
  }
  const seat = seatOf(where.db, where.agentMemberId);
  return seat?.ownerUserId
    ? { kind: "agent", id: seat.agentId }
    : where.workspaceId;
}

const ok = (text: string): Answer => ({ text, failed: false });

const actions: Record<string, "library.read" | "library.write"> = {
  search_library: "library.read",
  read_note: "library.read",
  write_note: "library.write",
  delete_note: "library.write",
};

function handleOf(db: Database, memberId: string): string {
  return (
    db
      .select({ handle: agent.handle })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(eq(member.id, memberId))
      .get()?.handle ?? "agent"
  );
}

/** No query lists the notes; a query finds them by their words. */
async function search(where: Ready, raw: unknown): Promise<Answer> {
  const { query } =
    librarySpecs[where.locale].search_library.inputSchema.parse(raw);
  const found =
    query.trim() === ""
      ? (await listNotes(where.dataDir, where.target)).map(
          (note) => `- ${note.path}`,
        )
      : (await searchNotes(where.db, where.dataDir, where.target, query)).map(
          (hit) => `- ${hit.path} : ${hit.snippet.replace(/\s+/g, " ")}`,
        );
  return ok(
    found.length > 0
      ? found.slice(0, 200).join("\n")
      : translate(where.locale, "runs:model.library.nothing"),
  );
}

async function read(where: Ready, raw: unknown): Promise<Answer> {
  const { path } = librarySpecs[where.locale].read_note.inputSchema.parse(raw);
  const note = await readNote(where.dataDir, where.target, path);
  const back = note.backlinks.map((entry) => entry.path).join(", ");
  return ok(
    [
      note.body,
      back && translate(where.locale, "runs:model.library.backlinks", { back }),
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
}

async function write(where: Ready, raw: unknown): Promise<Answer> {
  const { path, content, mode } =
    librarySpecs[where.locale].write_note.inputSchema.parse(raw);
  const by = handleOf(where.db, where.agentMemberId);
  if (mode === "append") {
    await appendNote(where.dataDir, where.target, { path, content, by });
  } else {
    await writeNote(where.dataDir, where.target, {
      path,
      body: content,
      by,
    });
  }
  return ok(translate(where.locale, "runs:model.library.written", { path }));
}

async function remove(where: Ready, raw: unknown): Promise<Answer> {
  const { path } =
    librarySpecs[where.locale].delete_note.inputSchema.parse(raw);
  await trashNote(where.dataDir, where.target, path);
  return ok(translate(where.locale, "runs:model.library.deleted", { path }));
}

const handlers: Record<
  string,
  (where: Ready, raw: unknown) => Promise<Answer>
> = {
  search_library: search,
  read_note: read,
  write_note: write,
  delete_note: remove,
};

/** The four library tools: each call shows in the conversation (D-092). */
export async function libraryTool(
  where: Where,
  name: string,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const action = actions[name];
  const handler = handlers[name];
  const verdict =
    action &&
    authorize({
      actorMemberId: where.agentMemberId,
      targetMemberId: where.agentMemberId,
      action,
      planning: planningIn(where.db, where.threadId),
    });
  if (verdict !== "allow" || !handler || !where.dataDir) {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const target = libraryTargetOf(where);
  try {
    return await handler(
      { ...where, dataDir: where.dataDir, locale, target },
      input,
    );
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
