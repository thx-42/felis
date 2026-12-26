import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { agent, thread, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

const ownerId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

/** The personal agent that stands for its owner in their workspaces (D-427). */
export const representative = sqliteTable("representative", {
  userId: ownerId().primaryKey(),
  agentId: text("agent_id")
    .notNull()
    .references(() => agent.id, { onDelete: "cascade" }),
  rhythm: text("rhythm", { enum: ["morning", "twice", "live"] }).notNull(),
  /** Pushes a notice when someone needs its owner urgently. */
  alerts: integer("alerts", { mode: "boolean" }).notNull().default(true),
  /** Answers the agents that ask its owner something (D-429). */
  answersAgents: integer("answers_agents", { mode: "boolean" })
    .notNull()
    .default(true),
  /** Lets them write a file its owner would be asked about (D-429). */
  accepts: integer("accepts", { mode: "boolean" }).notNull().default(false),
  /** Works on the computers of the workspace it is in (D-430). */
  computers: integer("computers", { mode: "boolean" }).notNull().default(false),
});

/** What it may do in one workspace; without a row it does not read it. */
export const representativePlace = sqliteTable(
  "representative_place",
  {
    userId: ownerId(),
    workspaceId: workspaceId(),
    level: text("level", { enum: ["report", "prepare", "answer"] }).notNull(),
    /** The last message it read there, and when. */
    readThrough: text("read_through"),
    readAt: at("read_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workspaceId] })],
);

/** One line of its report: something that happened, or someone who waits. */
export const representativeItem = sqliteTable(
  "representative_item",
  {
    id: text("id").primaryKey(),
    userId: ownerId(),
    workspaceId: workspaceId(),
    threadId: text("thread_id")
      .notNull()
      .references(() => thread.id, { onDelete: "cascade" }),
    /** The message it is about: told once. */
    messageId: text("message_id").notNull(),
    text: text("text").notNull(),
    status: text("status", {
      enum: ["news", "asks", "mine", "sent", "alone"],
    }).notNull(),
    /** The reply it prepared, then the one that was sent. */
    reply: text("reply"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("representative_item_message").on(t.userId, t.messageId),
    index("representative_item_place").on(t.userId, t.workspaceId, t.id),
  ],
);
