import type { ActivityAllowedBy } from "@felis/shared";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { workspace } from "./schema.ts";

/**
 * What an agent changed inside felis (agenda, library, memory…), written once
 * and never changed nor deleted by any route. Tool calls stay in `tool_call`.
 */
export const activityEntry = sqliteTable(
  "activity_entry",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    /** Null when a human acted directly. */
    agentMemberId: text("agent_member_id"),
    /** The human the agent worked for; null for a run nobody asked for. */
    forMemberId: text("for_member_id"),
    kind: text("kind").notNull(),
    objectType: text("object_type").notNull(),
    objectId: text("object_id").notNull(),
    summaryKey: text("summary_key").notNull(),
    summaryParams: text("summary_params", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull(),
    /** Masked before being written: no secret value ever lands here. */
    before: text("before_json", { mode: "json" }).$type<unknown>(),
    after: text("after_json", { mode: "json" }).$type<unknown>(),
    allowedBy: text("allowed_by", {
      mode: "json",
    }).$type<ActivityAllowedBy>(),
    toolCallId: text("tool_call_id"),
  },
  (t) => [
    index("activity_entry_workspace_at_index").on(t.workspaceId, t.at, t.id),
    index("activity_entry_tool_call_index").on(t.toolCallId),
  ],
);
