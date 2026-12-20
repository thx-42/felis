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

/** Waiting to be read, read, or unreadable (damaged, protected, unknown kind). */
export const documentStatuses = ["pending", "read", "failed"] as const;
export const documentStatusSchema = z.enum(documentStatuses);

/** One thing the agent noted in the file, and where it is in it. */
export const documentDataSchema = z.object({
  key: z.string().max(80),
  value: z.string().max(500),
  where: z.string().max(80),
});
export type DocumentData = z.infer<typeof documentDataSchema>;

export const documentNoteSchema = z.object({
  body: z.string(),
  /** Who wrote it: a member's name, agent or human. */
  by: z.string(),
  /** ISO date. */
  at: z.string(),
});
export type DocumentNote = z.infer<typeof documentNoteSchema>;

/** A party the reading agent picked out of a file (issuer, agency, doctor…). */
/**
 * What a party is (« caisse de sécurité sociale agricole »), from the document
 * or the model's own knowledge, and how sure the agent is (D-306).
 */
export const partyAboutSchema = z.object({
  text: z.string().min(1).max(300),
  fromKnowledge: z.boolean(),
  confidence: z.number().int().min(0).max(100),
});
export type PartyAbout = z.infer<typeof partyAboutSchema>;

export const documentPartySchema = z.object({
  name: z.string().min(1).max(200),
  kind: z.enum(["person", "company"]),
  data: z.array(documentDataSchema).max(10),
  // Readings and questions stored before D-306 have none.
  about: partyAboutSchema.nullable().default(null),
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
/**
 * Where a file is in its reading: waiting its turn, its text being read
 * (OCR for a scan), the agent reading it, done; or stopped with a problem
 * (D-305).
 */
export const documentStages = [
  "queued",
  "text",
  "analysis",
  "done",
  "textOnly",
  "failed",
] as const;
export const documentStageSchema = z.enum(documentStages);
export type DocumentStage = z.infer<typeof documentStageSchema>;

/** Why a reading stopped short: the file, or the agent's part. */
export const documentProblems = [
  "unreadableType",
  "damaged",
  "missing",
  "noText",
  "noReader",
  "agentFailed",
] as const;
export const documentProblemSchema = z.enum(documentProblems);
export type DocumentProblem = z.infer<typeof documentProblemSchema>;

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
  stage: documentStageSchema,
  problem: documentProblemSchema.nullable(),
  /** Its place in the reading queue (1 is next), while it waits. */
  position: z.number().int().positive().nullable(),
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
