import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { libraryKey } from "../library/note-file.ts";
import { documentReadingSchema, type ReadingAgent } from "./reading-types.ts";

/** Bump whenever the reading contract or stored outcome schema changes. */
export const READING_CONTRACT_VERSION = 2;

const output = z.object({
  reading: documentReadingSchema,
  readerMemberId: z.string(),
});

function digestOf(text: string, contractVersion: number): string {
  return createHash("sha256")
    .update(`${contractVersion}\n${text}`)
    .digest("hex");
}

// A failed long read resumes from its last successful slice. Retire slices on commit.
export function checkpoint(
  reader: ReadingAgent,
  input: Parameters<ReadingAgent>[0],
  contractVersion = READING_CONTRACT_VERSION,
) {
  const { path, db } = input;
  const key =
    (path.startsWith("sources/") ? "feed:" : "") + libraryKey(input.target);
  const digest = digestOf(input.text, contractVersion);
  return async (offset: number) => {
    const text = input.text.slice(offset, offset + 20000);
    const row = db.get<{ outcome: string }>(
      sql`SELECT outcome FROM reading_part WHERE library_key=${key} AND path=${path} AND part=${offset} AND digest=${digest}`,
    );
    if (row) {
      const cached = output.safeParse(JSON.parse(row.outcome));
      if (cached.success) return cached.data;
    }
    const result = await reader({ ...input, text });
    if (result)
      db.run(sql`INSERT OR REPLACE INTO reading_part(library_key,path,part,digest,outcome)
 SELECT library_key,path,${offset},${digest},${JSON.stringify(result)} FROM document_text WHERE library_key=${key} AND path=${path}`);
    return result;
  };
}
