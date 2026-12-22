import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/**
 * What to do after a document (D-303): its deadline and who to answer, each
 * with how sure the reading agent is. Proposed in Today to the person it is
 * for, until they choose or set it aside.
 */
export const followUp = sqliteTable(
  "follow_up",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    libraryKey: text("library_key").notNull(),
    docPath: text("doc_path").notNull(),
    /** Who the document is for: the one who added it. */
    forMemberId: text("for_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    /** The agent that read it, and does what is chosen. */
    agentMemberId: text("agent_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** YYYY-MM-DD. */
    dueDate: text("due_date"),
    dueConfidence: integer("due_confidence").notNull(),
    replyTo: text("reply_to"),
    replyConfidence: integer("reply_confidence").notNull(),
    /** What the agent needs to know before it can help (D-307). */
    question: text("question"),
    /** Whether a written draft helps: written at once, or only proposed (D-358). */
    draftMode: text("draft_mode", { enum: ["prepare", "offer"] }),
    /** The draft itself: shown to this person, never sent by itself. */
    draft: text("draft"),
    status: text("status", {
      enum: ["proposed", "done", "dismissed"],
    }).notNull(),
    /** What was done: calendar, reminder, mail, and by whom (alone or chosen). */
    done: text("done_json", { mode: "json" }).$type<unknown>().notNull(),
    createdAt: at("created_at").notNull(),
    decidedAt: at("decided_at"),
  },
  (t) => [
    index("follow_up_for").on(t.forMemberId, t.status),
    index("follow_up_doc").on(t.libraryKey, t.docPath),
  ],
);
