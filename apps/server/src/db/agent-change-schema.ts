import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { agent, member, toolCall, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/**
 * What a chief did, or asked to do, to one of its reports (D-085), and the
 * agents a human deleted: `chiefMemberId` is then that human (D-240).
 */
export const agentChange = sqliteTable("agent_change", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  chiefMemberId: text("chief_member_id")
    .notNull()
    .references(() => member.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["create", "update", "retire"] }).notNull(),
  /** Absent until a creation is applied. */
  agentId: text("agent_id").references(() => agent.id, {
    onDelete: "cascade",
  }),
  /** The agent's `.md` before and after; absent before a creation. */
  before: text("before_md"),
  after: text("after_md"),
  status: text("status", {
    enum: ["pending", "applied", "declined", "undone"],
  })
    .notNull()
    .default("pending"),
  decidedByMemberId: text("decided_by_member_id").references(() => member.id),
  createdAt: at("created_at").notNull(),
  decidedAt: at("decided_at"),
});

/**
 * One answer to an ask a role wanted a yes for (D-298): the first closes it,
 * or all must say yes and one no is enough. One per member and call.
 */
export const approvalVote = sqliteTable(
  "approval_vote",
  {
    toolCallId: text("tool_call_id")
      .notNull()
      .references(() => toolCall.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    decision: text("decision", { enum: ["allow", "deny"] }).notNull(),
    at: at("at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.toolCallId, t.memberId] })],
);
