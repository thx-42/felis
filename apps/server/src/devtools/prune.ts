import { sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";

/**
 * Drops what no recorded step points to any more: deleting a conversation
 * removes its steps with its runs, not the texts they shared (D-276). Run at
 * start-up, before any step can be halfway through recording.
 */
export function pruneDevtoolsBlobs(db: Database): number {
  return db.run(sql`
    DELETE FROM devtools_blob WHERE hash NOT IN (
      SELECT instructions_hash FROM devtools_step
      UNION SELECT pieces_hash FROM devtools_step
      UNION SELECT tools_hash FROM devtools_step
      UNION SELECT value FROM devtools_step, json_each(devtools_step.message_hashes)
      UNION SELECT value FROM devtools_step, json_each(devtools_step.response_hashes)
    )`).changes;
}
