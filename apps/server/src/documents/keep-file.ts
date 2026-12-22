import { readFile } from "node:fs/promises";
import type { Locale } from "@felis/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { recordAgentChange } from "../activity/record.ts";
import { uploadPath } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { agent, card, member, upload } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { addDocument } from "../library/document-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { ensureMemberCards } from "../people/card-store.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import type { ToolOutcome } from "../runs/tool-outcome.ts";

export const keepFileToolName = "keep_file";

const keepSpecs = perLocale((locale: Locale) => {
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return {
    description: say("runs:tools.keepFile"),
    inputSchema: z.strictObject({
      name: z
        .string()
        .trim()
        .min(1)
        .max(255)
        .describe(say("runs:tools.keepFileName")),
      shared: z
        .boolean()
        .default(false)
        .describe(say("runs:tools.keepFileShared")),
    }),
  };
});

export const keepFileToolSpec = (locale: Locale) => ({
  [keepFileToolName]: keepSpecs[locale],
});

/** Keeping a file shared asks the requester's « create » line; private, too. */
export function keepFileShared(input: unknown, locale: Locale): boolean {
  return keepSpecs[locale].inputSchema.safeParse(input).data?.shared === true;
}

/** The latest file of that name a human sent in this conversation. */
function sentFile(db: Database, threadId: string, name: string) {
  const row = db
    .select({ upload, userId: member.userId, agentId: member.agentId })
    .from(upload)
    .innerJoin(member, eq(member.id, upload.memberId))
    .where(and(eq(upload.threadId, threadId), eq(upload.name, name)))
    .orderBy(desc(upload.createdAt))
    .get();
  if (!row || row.agentId !== null) {
    throw new AppError("NOT_FOUND", "runs:model.keepFile.notFound", {
      params: { name },
    });
  }
  return row;
}

/** Where a private file goes: the sender's own personal agent's library. */
function privateTarget(db: Database, userId: string | null): LibraryTarget {
  const own =
    userId === null
      ? undefined
      : db
          .select({ id: agent.id })
          .from(agent)
          .where(and(eq(agent.ownerUserId, userId), isNull(agent.retiredAt)))
          .get();
  if (!own) {
    throw new AppError("INVALID_REQUEST", "runs:model.keepFile.noPrivate");
  }
  return { kind: "agent", id: own.id };
}

function senderCard(deps: ExecuteDeps, job: Job, memberId: string): string[] {
  ensureMemberCards({
    db: deps.db,
    workspaceId: job.workspaceId,
    memberId,
    masker: deps.registry,
  });
  const row = deps.db
    .select({ id: card.id })
    .from(card)
    .where(
      and(eq(card.workspaceId, job.workspaceId), eq(card.memberId, memberId)),
    )
    .get();
  return row ? [row.id] : [];
}

/**
 * Keeps a file sent in the conversation (felis or a messaging app) in a
 * library, where it is read and classified (D-359): the sender's own,
 * private, by default; the workspace's only when they said so.
 */
export async function performKeepFile(
  deps: ExecuteDeps,
  job: Job,
  raw: unknown,
  locale: Locale,
): Promise<ToolOutcome> {
  const input = keepSpecs[locale].inputSchema.parse(raw);
  if (!deps.dataDir)
    throw new AppError("NOT_FOUND", "runs:model.keepFile.notFound");
  const sent = sentFile(deps.db, job.threadId, input.name);
  const memberId = sent.upload.memberId;
  if (memberId === null) {
    throw new AppError("NOT_FOUND", "runs:model.keepFile.notFound", {
      params: { name: input.name },
    });
  }
  const target: LibraryTarget = input.shared
    ? job.workspaceId
    : privateTarget(deps.db, sent.userId);
  const doc = await addDocument(
    { db: deps.db, dataDir: deps.dataDir },
    target,
    {
      name: sent.upload.name,
      mediaType: sent.upload.mediaType,
      bytes: new Uint8Array(
        await readFile(uploadPath(deps.dataDir, sent.upload)),
      ),
      source: "conversation",
      addedBy: memberId,
      people: input.shared ? senderCard(deps, job, memberId) : [],
    },
  );
  recordAgentChange(
    { ...job, db: deps.db, registry: deps.registry },
    {
      kind: "library",
      objectType: "document",
      objectId: doc.path,
      summaryKey: input.shared ? "documentKeptShared" : "documentKeptPrivate",
      summaryParams: { name: doc.name },
      after: { path: doc.path, shared: input.shared },
    },
  );
  const text = translate(
    locale,
    input.shared ? "runs:model.keepFile.shared" : "runs:model.keepFile.private",
    { name: doc.name, path: doc.path },
  );
  return { forModel: text, display: text, exitCode: null, failed: false };
}
