import {
  type DocumentData,
  type DocumentNote,
  type DocumentReadMethod,
  documentDataSchema,
  documentReadMethodSchema,
} from "@felis/shared";
import { z } from "zod";
import { invalidDocument } from "./document-errors.ts";
import type { NoteContent } from "./note-file.ts";
import { serializeNoteContent } from "./note-header.ts";

export type DocumentSource = "upload" | "conversation" | "messaging" | "email";

const storedPartySchema = z.object({
  name: z.string(),
  kind: z.enum(["person", "company"]),
  data: z.array(documentDataSchema).optional(),
  role: z.string().nullable(),
  about: z.string().nullable(),
});
/** A party as the file's header keeps it: its part here and what it is. */
export type StoredParty = z.infer<typeof storedPartySchema>;

/** The companion note's parsed reading, before it becomes API shapes. */
export type StoredDocument = {
  path: string;
  name: string;
  /** Its readable title; null before the agent read it. */
  title: string | null;
  /** True once a human renamed it: a new reading keeps their title. */
  titleByHuman: boolean;
  parties: StoredParty[];
  mediaType: string;
  type: string | null;
  date: string;
  source: string;
  summary: string | null;
  data: DocumentData[];
  read: DocumentReadMethod | null;
  /** Card ids linked to the document. */
  people: string[];
  /** The member who added the file, if known. */
  addedBy: string | null;
  /** The agent member that read and classified it. */
  classifiedBy: string | null;
  notes: DocumentNote[];
  header: Record<string, unknown>;
};

const headerSchema = z.object({
  file: z.string().optional(),
  title: z.string().nullable().optional(),
  title_by_human: z.boolean().optional(),
  parties: z.array(storedPartySchema).optional(),
  media_type: z.string().optional(),
  type: z.string().nullable().optional(),
  date: z.string().optional(),
  source: z.string().optional(),
  summary: z.string().nullable().optional(),
  data: z.array(documentDataSchema).optional(),
  read: documentReadMethodSchema.nullable().optional(),
  people: z.array(z.string()).optional(),
  added_by: z.string().nullable().optional(),
  classified_by: z.string().nullable().optional(),
});

const noteHeading = "## Note — ";
/** A line of a note's body that looks like a heading, escaped or not. */
const headingLike = /^\\*## Note — /;

/** A body never forges another note: its heading-like lines get one more backslash. */
const escapeBody = (body: string) =>
  body
    .split("\n")
    .map((line) => (headingLike.test(line) ? `\\${line}` : line))
    .join("\n");

const unescapeLine = (line: string) =>
  line.startsWith("\\") && headingLike.test(line) ? line.slice(1) : line;

/** Each note is one readable Markdown block with its author and date. */
export function serializeDocumentNotes(notes: readonly DocumentNote[]): string {
  if (notes.length === 0) return "";
  return `${notes
    .map(
      (note) =>
        `${noteHeading}${note.by} — ${note.at}\n\n${escapeBody(note.body)}`,
    )
    .join("\n\n")}\n`;
}

export function parseDocumentNotes(body: string): DocumentNote[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const notes: DocumentNote[] = [];
  let current: { by: string; at: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    notes.push({
      body: current.lines.join("\n").trim(),
      by: current.by,
      at: current.at,
    });
    current = null;
  };
  for (const line of lines) {
    if (!line.startsWith(noteHeading)) {
      if (current) current.lines.push(unescapeLine(line));
      continue;
    }
    flush();
    const rest = line.slice(noteHeading.length);
    const split = rest.lastIndexOf(" — ");
    if (split === -1) continue;
    current = {
      by: rest.slice(0, split),
      at: rest.slice(split + " — ".length),
      lines: [],
    };
  }
  flush();
  return notes;
}

export function storedDocumentOf(
  path: string,
  content: NoteContent,
): StoredDocument {
  const parsed = headerSchema.safeParse(content.header);
  if (!parsed.success) {
    throw invalidDocument("documentReadFailed", { path }, parsed.error);
  }
  const header = parsed.data;
  return {
    path,
    name: header.file ?? path.slice("documents/".length),
    title: header.title ?? null,
    titleByHuman: header.title_by_human === true,
    parties: header.parties ?? [],
    mediaType: header.media_type ?? "application/octet-stream",
    type: header.type ?? null,
    date: header.date ?? "",
    source: header.source ?? "upload",
    summary: header.summary ?? null,
    data: header.data ?? [],
    read: header.read ?? null,
    people: header.people ?? [],
    addedBy: header.added_by ?? null,
    classifiedBy: header.classified_by ?? null,
    notes: parseDocumentNotes(content.body),
    header: content.header,
  };
}

export function companionContent(
  header: Record<string, unknown>,
  notes: readonly DocumentNote[],
): string {
  return serializeNoteContent(header, serializeDocumentNotes(notes));
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
