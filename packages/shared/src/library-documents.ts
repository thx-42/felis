import { z } from "zod";
import { personCardKindSchema } from "./people-card.ts";

/**
 * The files of a library: read once (PDF text, OCR, docx), summed up by the
 * agent, annotated by agents and humans, found again by what they say.
 */
export const documentReadMethods = [
  "pdf-text",
  "ocr",
  "docx",
  "plain",
] as const;
export const documentReadMethodSchema = z.enum(documentReadMethods);
export type DocumentReadMethod = z.infer<typeof documentReadMethodSchema>;

/**
 * Being read, read, or unreadable (damaged, protected, unknown kind). `waiting`
 * has its text but waits for its batch or a click to be classified;
 * `unclassified` could not be classified and stays so until asked again.
 */
export const documentStatuses = [
  "pending",
  "waiting",
  "unclassified",
  "read",
  "failed",
] as const;
export const documentStatusSchema = z.enum(documentStatuses);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/** When new files are classified: each at once, five together, or on demand. */
export const ingestionModes = ["auto", "batch", "manual"] as const;
export const ingestionModeSchema = z.enum(ingestionModes);
export type IngestionMode = z.infer<typeof ingestionModeSchema>;
export const ingestionBatchSize = 5;
export const setIngestionSchema = z.strictObject({ mode: ingestionModeSchema });
export const ingestionSchema = z.object({
  mode: ingestionModeSchema,
  /** Files still to classify among those the reader may release. */
  waiting: z.number().int().nonnegative(),
  canChange: z.boolean(),
});
export type Ingestion = z.infer<typeof ingestionSchema>;

/** One thing the agent noted in the file, and where it is in it. */
export const documentDataSchema = z.object({
  key: z.string().max(80),
  value: z.string().max(500),
  where: z.string().max(80),
});
export type DocumentData = z.infer<typeof documentDataSchema>;

/** One category per kind of file, whatever the case the reading wrote it in; "" when unknown. */
export function documentCategory(type: string | null): string {
  const name = (type ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return name.slice(0, 1).toUpperCase() + name.slice(1);
}

export const documentNoteSchema = z.object({
  body: z.string(),
  /** Who wrote it: a member's name, agent or human. */
  by: z.string(),
  /** ISO date. */
  at: z.string(),
});
export type DocumentNote = z.infer<typeof documentNoteSchema>;

/** A party the reading agent picked out of a file (issuer, agency, doctor…). */
export const documentPartySchema = z.object({
  name: z.string().min(1).max(200),
  kind: z.enum(["person", "company"]),
  data: z.array(documentDataSchema).max(10),
});
export type DocumentParty = z.infer<typeof documentPartySchema>;

/** A card linked to a document, as the human reader may see it. */
export const documentPersonSchema = z.object({
  cardId: z.string(),
  name: z.string(),
  kind: personCardKindSchema,
});
export type DocumentPerson = z.infer<typeof documentPersonSchema>;

/** Where a search found a file, and the words around the match. */
export const documentHitPlaces = ["name", "data", "notes", "text"] as const;
export const documentHitSchema = z.object({
  where: z.enum(documentHitPlaces),
  snippet: z.string(),
});
export type DocumentHit = z.infer<typeof documentHitSchema>;

export const documentSummarySchema = z.object({
  /** Its path in the library, under `documents/`. */
  path: z.string(),
  name: z.string(),
  mediaType: z.string(),
  /** The kind the agent gave it: invoice, contract… null before it read it. */
  type: z.string().nullable(),
  /** The file's own date, as the agent read it; else the day it was added. */
  date: z.string(),
  status: documentStatusSchema,
  noteCount: z.number().int().nonnegative(),
  hit: documentHitSchema.optional(),
  people: z.array(documentPersonSchema),
  /** The agent that read and classified it; null before. */
  classifiedBy: z.string().nullable(),
});
export type DocumentSummary = z.infer<typeof documentSummarySchema>;

export const documentListSchema = z.object({
  documents: z.array(documentSummarySchema),
});

export const documentDetailSchema = documentSummarySchema.extend({
  summary: z.string().nullable(),
  data: z.array(documentDataSchema),
  notes: z.array(documentNoteSchema),
  /** The text the search reads; null until read. */
  text: z.string().nullable(),
  read: documentReadMethodSchema.nullable(),
  pages: z.number().int().nonnegative(),
});
export type DocumentDetail = z.infer<typeof documentDetailSchema>;

export const addDocumentNoteSchema = z.strictObject({
  body: z.string().trim().min(1).max(4000),
});
export type AddDocumentNote = z.infer<typeof addDocumentNoteSchema>;

export const setDocumentPeopleSchema = z.strictObject({
  path: z.string().min(1).max(807),
  people: z.array(z.string().min(1).max(100)).max(200),
});
export type SetDocumentPeople = z.infer<typeof setDocumentPeopleSchema>;
