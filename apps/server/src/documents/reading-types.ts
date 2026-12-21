import {
  documentDataSchema,
  documentPartySchema,
  dossierEventSchema,
} from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { relationSchema } from "./relations.ts";
/** What the reading agent returns for a file: checked before writing the note. */
export const documentReadingSchema = z.object({
  /** A short readable title for the file's sheet (« Devis salle de bains »). */
  title: z.string().min(1).max(120).nullable().default(null),
  type: z.string().min(1).max(80),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  summary: z.string().min(1).max(1000),
  data: z.array(documentDataSchema).max(50),
  events: z.array(dossierEventSchema).max(100).default([]),
  relations: z.array(relationSchema).max(20).default([]),
  parties: z.array(documentPartySchema).max(10),
  followUp: z
    .object({
      title: z.string().min(1).max(200),
      due: z.iso.date().nullable(),
      dueConfidence: z.number().int().min(0).max(100),
      replyTo: z.email().nullable(),
      replyConfidence: z.number().int().min(0).max(100),
      /** What the agent must ask before it can take it on; null when it can. */
      question: z.string().min(1).max(300).nullable().default(null),
    })
    .nullable(),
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

export const modelPartySchema = documentPartySchema.extend({
  data: z
    .array(
      documentPartySchema.shape.data.element.required({ confidence: true }),
    )
    .max(10),
});
const modelRelationSchema = relationSchema
  .omit({ party: true })
  .extend({ partyId: z.number().int().min(1).max(10) });
export const modelReadingSchema = documentReadingSchema.extend({
  relations: z.array(modelRelationSchema).max(20).default([]),
  parties: z.array(modelPartySchema).max(10),
});
