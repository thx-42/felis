import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { channel, member, message, thread, user, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/** One thing remembered, by the whole workspace or by one agent (D-092). */
export const memory = sqliteTable(
  "memory",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    /** The agent whose memory it is; null for the shared one. */
    ownerMemberId: text("owner_member_id").references(() => member.id, {
      onDelete: "cascade",
    }),
    type: text("type", {
      enum: ["permanent", "mentioned", "inferred", "temporary"],
    }).notNull(),
    confidence: text("confidence", { enum: ["sure", "likely", "guess"] }),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    text: text("text").notNull(),
    /** Set: what the agent knows of this person, read only when they speak (D-226). */
    aboutUserId: text("about_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    /** A personal agent takes it into every workspace (D-112). */
    travels: integer("travels", { mode: "boolean" }).notNull().default(false),
    authorMemberId: text("author_member_id")
      .notNull()
      .references(() => member.id),
    sourceThreadId: text("source_thread_id").references(() => thread.id, {
      onDelete: "set null",
    }),
    /** Noted in a closed room: it never leaves it (D-230). */
    roomId: text("room_id").references(() => channel.id, {
      onDelete: "cascade",
    }),
    sourceMessageId: text("source_message_id").references(() => message.id, {
      onDelete: "set null",
    }),
    /** Platform where this memory was noted ("felis" or a Gateway network). */
    platform: text("platform", {
      enum: [
        "felis",
        "telegram",
        "discord",
        "whatsapp",
        "imessage",
        "matrix",
        "slack",
      ],
    }),
    /** True when the memory only applies on `platform`. */
    platformOnly: integer("platform_only", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
    expiresAt: at("expires_at"),
  },
  (t) => [index("memory_scope").on(t.workspaceId, t.ownerMemberId)],
);
