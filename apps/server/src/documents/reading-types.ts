import {
  documentDataSchema,
  documentPartySchema,
  dossierEventSchema,
} from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { relationSchema } from "./relations.ts";

/** A model counts badly: what is too long is cut, instead of losing the whole reading. */
const cut = (max: number) =>
  z
    .string()
    .overwrite((text) => text.slice(0, max))
    .max(max);
const atMost = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .overwrite((items) => items.slice(0, max))
    .max(max);

export const readDataSchema = documentDataSchema.extend({
  key: cut(80),
  value: cut(500),
  where: cut(80),
});

const confidence = z.number().int().min(0).max(100);
/** What a file says of a party, and how sure the reader is that it is theirs. */
const partyDataSchema = readDataSchema.extend({
  confidence: confidence.optional(),
});

export const followUpSchema = z.object({
  title: cut(200).min(1),
  due: z.iso.date().nullable(),
  dueConfidence: z.number().int().min(0).max(100),
  replyTo: z.email().nullable(),
  replyConfidence: z.number().int().min(0).max(100),
  /** What the agent must ask before it can take it on; null when it can. */
  question: cut(300).min(1).nullable().default(null),
  /** Whether a written reply or letter would help the person (D-358). */
  draft: z.enum(["prepare", "offer", "none"]).default("none"),
});

/** What the reading agent returns for a file: checked before writing the note. */
export const documentReadingSchema = z.object({
  /** A short readable title for the file's sheet (« Devis salle de bains »). */
  title: cut(120).nullable().default(null),
  type: cut(80).min(1),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  summary: cut(1000).min(1),
  // A month of bank operations runs well past fifty lines.
  data: atMost(readDataSchema, 200),
  events: atMost(dossierEventSchema, 100).default([]),
  parties: atMost(
    documentPartySchema.extend({
      name: cut(200).min(1),
      data: atMost(partyDataSchema, 10),
    }),
    10,
  ),
  // After the parties: a tie names them by position, and the model writes in this order.
  relations: atMost(relationSchema, 20).default([]),
  followUp: followUpSchema.nullable(),
});
export type DocumentReading = z.infer<typeof documentReadingSchema>;

export type ReadingOutcome = {
  reading: DocumentReading;
  readerMemberId: string;
};

export type ReadingAgent = (input: {
  db: Database;
  dataDir: string;
  target: LibraryTarget;
  path: string;
  name: string;
  text: string;
}) => Promise<ReadingOutcome | null>;

export const modelDataSchema = readDataSchema.extend({ confidence });
export const modelPartySchema = documentPartySchema.extend({
  name: cut(200).min(1),
  data: atMost(modelDataSchema, 10),
});
export const modelRelationSchema = relationSchema
  .omit({ party: true, toParty: true })
  .extend({
    partyId: z.number().int().min(1).max(10),
    toPartyId: z.number().int().min(1).max(10).nullish(),
    cardId: z.string().max(100).nullish(),
  });
export const modelReadingSchema = documentReadingSchema.extend({
  relations: atMost(modelRelationSchema, 20).default([]),
  parties: atMost(modelPartySchema, 10),
});
