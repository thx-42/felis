import type { WorkflowGraph } from "@felis/shared";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, thread, workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/** An automation of a workspace: a graph of nodes, run when its trigger fires. */
export const workflow = sqliteTable("workflow", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  graph: text("graph_json", { mode: "json" }).$type<WorkflowGraph>().notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** The member who last changed it, and who it then was (a human or an agent). */
  updatedByMemberId: text("updated_by_member_id")
    .notNull()
    .references(() => member.id),
  createdAt: at("created_at").notNull(),
  updatedAt: at("updated_at").notNull(),
});

/** A workflow an agent drafted; nothing runs until a human accepts it. */
export const workflowProposal = sqliteTable("workflow_proposal", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  /** Set when it changes an existing workflow. */
  workflowId: text("workflow_id").references(() => workflow.id, {
    onDelete: "cascade",
  }),
  agentMemberId: text("agent_member_id")
    .notNull()
    .references(() => member.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  graph: text("graph_json", { mode: "json" }).$type<WorkflowGraph>().notNull(),
  status: text("status", { enum: ["pending", "accepted", "declined"] })
    .notNull()
    .default("pending"),
  decidedByMemberId: text("decided_by_member_id").references(() => member.id),
  createdAt: at("created_at").notNull(),
  decidedAt: at("decided_at"),
});

/**
 * Where a member talks an automation over with an agent, on its own page
 * (D-415): one conversation each, private like their chat with that agent.
 */
export const workflowChat = sqliteTable(
  "workflow_chat",
  {
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflow.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .unique()
      .references(() => thread.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.workflowId, t.memberId] })],
);

/** One execution of a workflow. */
export const workflowRun = sqliteTable(
  "workflow_run",
  {
    id: text("id").primaryKey(),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflow.id, { onDelete: "cascade" }),
    /** The trigger node that fired, and the member who launched it by hand. */
    triggerNodeId: text("trigger_node_id").notNull(),
    launchedByMemberId: text("launched_by_member_id"),
    /** A short name for what came in ("Ticket to Bangkok"), when known. */
    title: text("title"),
    /** The definition it started with; a resumed run needs the same. */
    graphHash: text("graph_hash"),
    status: text("status", {
      enum: ["running", "waiting", "done", "silent", "failed", "interrupted"],
    }).notNull(),
    error: text("error"),
    startedAt: at("started_at").notNull(),
    endedAt: at("ended_at"),
  },
  (t) => [index("workflow_run_recent").on(t.workflowId, t.startedAt)],
);

/** What one node of an execution did. */
export const workflowStep = sqliteTable(
  "workflow_step",
  {
    workflowRunId: text("workflow_run_id")
      .notNull()
      .references(() => workflowRun.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    status: text("status", {
      enum: ["running", "waiting", "done", "skipped", "failed"],
    }).notNull(),
    /** The fields other nodes read as `{{ node.field }}`. */
    output: text("output_json", { mode: "json" }).$type<
      Record<string, string>
    >(),
    /** The branch an "if" node took, to resume after a restart. */
    branch: text("branch", { enum: ["yes", "no"] }),
    /** The agent's run, for an agent node. */
    runId: text("run_id"),
    error: text("error"),
    startedAt: at("started_at").notNull(),
    endedAt: at("ended_at"),
  },
  (t) => [primaryKey({ columns: [t.workflowRunId, t.nodeId] })],
);
