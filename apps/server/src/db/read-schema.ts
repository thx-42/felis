import { primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, thread } from "./schema.ts";

export const readMarker = sqliteTable(
  "read_marker",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .references(() => thread.id, { onDelete: "cascade" }),
    lastReadMessageId: text("last_read_message_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.threadId] })],
);
