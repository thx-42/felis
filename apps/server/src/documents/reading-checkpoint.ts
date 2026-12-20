import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { libraryKey } from "../library/note-file.ts";
import { documentReadingSchema, type ReadingAgent } from "./reading-types.ts";

const output = z.object({
  reading: documentReadingSchema,
  readerMemberId: z.string(),
});

// A failed long read resumes from its last successful slice. Retire slices on commit.
export function checkpoint(
  reader: ReadingAgent,
  input: Parameters<ReadingAgent>[0],
) {
  const { path, db } = input;
  const key =
    (path.startsWith("sources/") ? "feed:" : "") + libraryKey(input.target);
  const digest = createHash("sha256").update(input.text).digest("hex");
  return async (offset: number) => {
    const text = input.text.slice(offset, offset + 20000);
    const row = db.get<{ outcome: string }>(
      sql`SELECT outcome FROM reading_part WHERE library_key=${key} AND path=${path} AND part=${offset} AND digest=${digest}`,
    );
    if (row) return output.parse(JSON.parse(row.outcome));
    const result = await reader({ ...input, text });
    if (result)
      db.run(sql`INSERT OR REPLACE INTO reading_part(library_key,path,part,digest,outcome)
 SELECT library_key,path,${offset},${digest},${JSON.stringify(result)} FROM document_text WHERE library_key=${key} AND path=${path}`);
    return result;
  };
}
