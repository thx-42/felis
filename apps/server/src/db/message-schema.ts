import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { thread } from "./schema.ts";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull();

export const message = sqliteTable(
  "message",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => thread.id, { onDelete: "cascade" }),
    authorMemberId: text("author_member_id").notNull(),
    bodyMd: text("body_md").notNull(),
    runId: text("run_id"),
    /** Read by the agent, not shown: what an interface sent (D-060). */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    card: text("card_json", { mode: "json" }).$type<unknown>(),
    /** Members, files and skills the message names (D-048). */
    mentions: text("mentions_json", { mode: "json" }).$type<unknown>(),
    /** The message it answers, as on Discord. */
    replyToId: text("reply_to_id"),
    /** The human an agent wrote it for: « Cookie, for Teo » (D-427). */
    forMemberId: text("for_member_id"),
    /** Sent while this run worked: it waits for the run's end, or steers it. */
    duringRunId: text("during_run_id"),
    delivery: text("delivery", { enum: ["now", "later"] }),
    /** When the run it steered read it. */
    deliveredAt: integer("delivered_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("message_thread_id_index").on(t.threadId, t.id)],
);
