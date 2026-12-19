import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";

/** Only for a main conversation already visible to the reader. */
export function lastPreview(db: Database, threadId: string) {
  const last = db
    .select({
      author: message.authorMemberId,
      at: message.createdAt,
      text: sql<string>`substr(${message.bodyMd},1,100)`,
    })
    .from(message)
    .where(and(eq(message.threadId, threadId), eq(message.hidden, false)))
    .orderBy(desc(message.id))
    .get();
  return last
    ? {
        preview: last.text,
        previewAt: last.at.toISOString(),
        previewAuthor: last.author,
      }
    : {};
}
