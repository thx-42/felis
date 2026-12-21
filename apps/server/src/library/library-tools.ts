import { type Locale, notePathSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { type ActivityWhere, recordAgentChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { maskFinancial } from "../documents/object-clues.ts";
import { AppError } from "../errors.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { refusalText } from "../permissions/requester.ts";
import { planningIn } from "../runs/plan.ts";
import {
  docScopeNow,
  mayOpenDocument,
  scopedDocumentTool,
} from "./doc-scope.ts";
import { listDocuments, searchDocuments } from "./document-store.ts";
import { documentToolNames, documentToolSpecs } from "./document-tools.ts";
import { dossierNames, dossierSpecs, dossierTool } from "./dossier-tools.ts";
import { searchNotes } from "./library-index.ts";
import { appendNote, listNotes, readNote, writeNote } from "./library-store.ts";
import { type LibraryTarget, readNoteBody } from "./note-file.ts";
import { libraryTargetOf } from "./tool-target.ts";
import { trashNote } from "./trash.ts";

export const libraryToolNames = [
  "search_library",
  "read_note",
  "write_note",
  "delete_note",
  ...documentToolNames,
  ...dossierNames,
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
  return {
    ...librarySpecs[locale],
    ...documentToolSpecs(locale),
    ...dossierSpecs(locale),
  };
}

type Where = ActivityWhere & {
  dataDir?: string | undefined;
  threadId?: string | undefined;
};
type Answer = { text: string; failed: boolean };
type Ready = Where & { dataDir: string; locale: Locale; target: LibraryTarget };

export { libraryTargetOf } from "./tool-target.ts";

const ok = (text: string): Answer => ({ text, failed: false });

const actions: Record<string, LibraryAction> = {
  ...Object.fromEntries(
    dossierNames.map((name) => [name, "library.read" as const]),
  ),
  search_library: "library.read",
  read_note: "library.read",
  write_note: "library.write",
  delete_note: "library.delete",
  document_read: "library.read",
  document_note: "library.write",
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

/** No query lists the notes and files; a query finds them by their words. */
async function search(where: Ready, raw: unknown): Promise<Answer> {
  const { query } =
    librarySpecs[where.locale].search_library.inputSchema.parse(raw);
  const found: string[] = [];
  const scope = docScopeNow();
  // "Only theirs": notes belong to nobody, so only their documents show.
  const allNotes = scope === "all";
  const mine = (path: string) => mayOpenDocument(where, scope, path);
  if (query.trim() === "") {
    const notes = allNotes ? await listNotes(where.dataDir, where.target) : [];
    const docs = await listDocuments(
      { db: where.db, dataDir: where.dataDir },
      where.target,
    );
    found.push(...notes.map((note) => `- ${note.path}`));
    for (const doc of docs) {
      if (await mine(doc.path)) found.push(`- ${doc.path}`);
    }
  } else {
    const notes = allNotes
      ? await searchNotes(where.db, where.dataDir, where.target, query)
      : [];
    found.push(
      ...notes.map(
        (hit) => `- ${hit.path} : ${hit.snippet.replace(/\s+/g, " ")}`,
      ),
    );
    let kept = 0;
    for (let offset = 0; kept < 50; offset += 50) {
      const hits = searchDocuments(where.db, where.target, query, 50, offset);
      for (const doc of hits) {
        if (kept >= 50) break;
        if (!(await mine(doc.path))) continue;
        kept += 1;
        const whereKey = `runs:model.library.where.${doc.hit?.where ?? "name"}`;
        const label = translate(where.locale, whereKey as TextKey);
        const snippet = (doc.hit?.snippet ?? "").replace(/\s+/g, " ");
        found.push(`- ${doc.path} (${label}) : ${snippet}`);
      }
      if (hits.length < 50 || allNotes) break;
    }
  }
  return ok(
    found.length > 0
      ? found.slice(0, 200).join("\n")
      : translate(where.locale, "runs:model.library.nothing"),
  );
}

async function read(where: Ready, raw: unknown): Promise<Answer> {
  const { path } = librarySpecs[where.locale].read_note.inputSchema.parse(raw);
  if (docScopeNow() !== "all") {
    return {
      text: refusalText(where.locale, { action: "library.read" }),
      failed: true,
    };
  }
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

/** The log keeps the start of a note: enough to see what changed. */
const logged = (body: string) => body.slice(0, 4000);

async function bodyBefore(where: Ready, path: string) {
  try {
    return logged(await readNoteBody(where.dataDir, where.target, path));
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
      return null;
    }
    throw error;
  }
}

async function write(where: Ready, raw: unknown): Promise<Answer> {
  const { path, content, mode } =
    librarySpecs[where.locale].write_note.inputSchema.parse(raw);
  const by = handleOf(where.db, where.agentMemberId);
  const before = mode === "append" ? null : await bodyBefore(where, path);
  if (mode === "append") {
    await appendNote(where.dataDir, where.target, { path, content, by });
  } else {
    await writeNote(where.dataDir, where.target, {
      path,
      body: content,
      by,
    });
  }
  recordAgentChange(where, {
    kind: "library",
    objectType: "note",
    objectId: path,
    summaryKey: mode === "append" ? "noteAppended" : "noteWritten",
    summaryParams: { path },
    before,
    after: logged(content),
  });
  return ok(translate(where.locale, "runs:model.library.written", { path }));
}

async function remove(where: Ready, raw: unknown): Promise<Answer> {
  const { path } =
    librarySpecs[where.locale].delete_note.inputSchema.parse(raw);
  const before = await bodyBefore(where, path);
  await trashNote(where.dataDir, where.target, path);
  recordAgentChange(where, {
    kind: "library",
    objectType: "note",
    objectId: path,
    summaryKey: "noteDeleted",
    summaryParams: { path },
    before,
  });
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

type LibraryAction = "library.read" | "library.write" | "library.delete";

/** The four library tools: each call shows in the conversation (D-092). */
export async function libraryTool(
  where: Where,
  name: string,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const action = actions[name];
  const handler = dossierNames.some((n) => n === name)
    ? (ready: Ready, value: unknown) => dossierTool(ready, name, value)
    : handlers[name];
  const isDocument = (documentToolNames as readonly string[]).includes(name);
  const run: ((ready: Ready, value: unknown) => Promise<Answer>) | undefined =
    isDocument
      ? (ready, value) => scopedDocumentTool(ready, name, value)
      : handler;
  const verdict =
    action &&
    authorize({
      actorMemberId: where.agentMemberId,
      targetMemberId: where.agentMemberId,
      action,
      planning: planningIn(where.db, where.threadId),
    });
  if (
    verdict !== "allow" ||
    !run ||
    !where.dataDir ||
    ((name === "write_note" || name === "delete_note") &&
      docScopeNow() !== "all")
  ) {
    return {
      text: refusalText(locale, { action: action ?? "library.read" }),
      failed: true,
    };
  }
  const target = libraryTargetOf(where);
  try {
    const result = await run(
      { ...where, dataDir: where.dataDir, locale, target },
      input,
    );
    return { ...result, text: maskFinancial(result.text) };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
