import type { Locale } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { type ActivityWhere, recordAgentChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { perLocale, type TextKey, translate } from "../i18n/i18n.ts";
import { noteDocument, readDocument } from "./document-store.ts";
import type { LibraryTarget } from "./note-file.ts";

export const documentToolNames = ["document_read", "document_note"] as const;

const documentSpecs = perLocale((locale: Locale) => {
  const say = (key: TextKey) => translate(locale, key);
  const path = z.string().max(807).describe(say("runs:tools.documentPath"));
  return {
    document_read: {
      description: say("runs:tools.readDocument"),
      inputSchema: z.object({
        path,
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(say("runs:tools.documentPage")),
      }),
    },
    document_note: {
      description: say("runs:tools.documentNote"),
      inputSchema: z.object({
        path,
        body: z
          .string()
          .trim()
          .min(1)
          .max(4000)
          .describe(say("runs:tools.documentNoteBody")),
      }),
    },
  };
});

export function documentToolSpecs(locale: Locale) {
  return documentSpecs[locale];
}

export type DocumentToolReady = ActivityWhere & {
  dataDir: string;
  locale: Locale;
  target: LibraryTarget;
};

type Answer = { text: string; failed: boolean };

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

type Say = (key: TextKey, params?: Record<string, string | number>) => string;

type DocumentView = Awaited<ReturnType<typeof readDocument>>;

function dataBlock(doc: DocumentView, say: Say): string | null {
  if (doc.data.length === 0) return null;
  const data = doc.data
    .map((item) =>
      say("runs:model.library.document.dataItem", {
        key: item.key,
        value: item.value,
        where: item.where,
      }),
    )
    .join("\n");
  return say("runs:model.library.document.data", { data });
}

function notesBlock(doc: DocumentView, say: Say): string | null {
  if (doc.notes.length === 0) return null;
  const notes = doc.notes
    .map((note) =>
      say("runs:model.library.document.noteItem", {
        by: note.by,
        at: note.at,
        body: note.body,
      }),
    )
    .join("\n");
  return say("runs:model.library.document.notes", { notes });
}

function textBlock(doc: DocumentView, page: number, say: Say): string {
  const text = doc.text ?? "";
  if (text === "") return say("runs:model.library.document.noText");
  const size = 8000;
  const total = Math.max(1, Math.ceil(text.length / size));
  const current = Math.min(Math.max(1, page), total);
  return say("runs:model.library.document.text", {
    page: current,
    total,
    text: text.slice((current - 1) * size, current * size),
  });
}

function documentText(doc: DocumentView, locale: Locale, page: number): string {
  const say: Say = (key, params) => translate(locale, key, params);
  const parts: Array<string | null> = [
    say("runs:model.library.document.heading", { path: doc.path }),
    doc.status === "pending"
      ? say("runs:model.library.document.pending")
      : null,
    doc.status === "failed" ? say("runs:model.library.document.failed") : null,
    doc.summary
      ? say("runs:model.library.document.summary", { summary: doc.summary })
      : null,
    dataBlock(doc, say),
    notesBlock(doc, say),
    textBlock(doc, page, say),
  ];
  return parts.filter((part): part is string => part !== null).join("\n\n");
}

async function readTool(
  where: DocumentToolReady,
  raw: unknown,
): Promise<Answer> {
  const input =
    documentSpecs[where.locale].document_read.inputSchema.parse(raw);
  const doc = await readDocument(
    { db: where.db, dataDir: where.dataDir },
    where.target,
    input.path,
  );
  return {
    text: documentText(doc, where.locale, input.page ?? 1),
    failed: false,
  };
}

async function noteTool(
  where: DocumentToolReady,
  raw: unknown,
): Promise<Answer> {
  const input =
    documentSpecs[where.locale].document_note.inputSchema.parse(raw);
  const by = handleOf(where.db, where.agentMemberId);
  await noteDocument(
    { db: where.db, dataDir: where.dataDir },
    where.target,
    input.path,
    { body: input.body, by },
  );
  recordAgentChange(where, {
    kind: "library",
    objectType: "note",
    objectId: input.path,
    summaryKey: "noteWritten",
    summaryParams: { path: input.path },
    after: input.body.slice(0, 4000),
  });
  return {
    text: translate(where.locale, "runs:model.library.document.noted", {
      path: input.path,
    }),
    failed: false,
  };
}

/** Runs the two document tools; authorization happened in `libraryTool`. */
export async function runDocumentTool(
  where: DocumentToolReady,
  name: string,
  raw: unknown,
): Promise<Answer> {
  return name === "document_read" ? readTool(where, raw) : noteTool(where, raw);
}
