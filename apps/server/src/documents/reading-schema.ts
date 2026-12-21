import { documentDataSchema, documentPartySchema } from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import type { LibraryTarget } from "../library/note-file.ts";

/** What the reading agent returns for a file: checked before writing the note. */
export const documentReadingSchema = z.object({
  type: z.string().min(1).max(80),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  summary: z.string().min(1).max(1000),
  data: z.array(documentDataSchema).max(50),
  parties: z.array(documentPartySchema).max(10),
  followUp: z
    .object({
      title: z.string().min(1).max(200),
      due: z.iso.date().nullable(),
      dueConfidence: z.number().int().min(0).max(100),
      replyTo: z.email().nullable(),
      replyConfidence: z.number().int().min(0).max(100),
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
