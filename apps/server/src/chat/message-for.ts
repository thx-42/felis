import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { threadMember } from "./threads.ts";

/** The message and where it sits, if the user may read its conversation. */
export function messageFor(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const member = threadMember(db, userId, row.threadId);
  return { row, member };
}
