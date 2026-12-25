import type { CodeSettings, ProjectSource } from "@felis/shared";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { boardCard } from "./board-schema.ts";
import { machine } from "./machine-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { agent, member, thread, workspace } from "./schema.ts";

const date = (name: string) => integer(name, { mode: "timestamp_ms" });

/** A repository and its isolated environment on a machine (tranche 14a). */
export const project = sqliteTable(
  "project",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    machineId: text("machine_id")
      .notNull()
      .references(() => machine.id),
    name: text("name").notNull(),
    source: text("source", { mode: "json" }).$type<ProjectSource>().notNull(),
    size: text("size", {
      enum: ["small", "medium", "large", "custom"],
    }).notNull(),
    /** SQLite keeps a quarter of a CPU as a real in this column (D-166). */
    cpus: integer("cpus").notNull(),
    memoryBytes: integer("memory_bytes").notNull(),
    diskBytes: integer("disk_bytes").notNull(),
    /** Minutes without use before it stops; null means never. */
    idleMinutes: integer("idle_minutes"),
    /** Last known activity (start, command, file); null when it was never used. */
    lastActiveAt: date("last_active_at"),
    localNetwork: integer("local_network", { mode: "boolean" })
      .notNull()
      .default(false),
    /** Environment variables, as `{{vault:name}}` references (D-139). */
    variables: text("variables", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull(),
    /** The command « Lancer » runs; null means detected from package.json. */
    runCommand: text("run_command"),
    /** The command « Problèmes » runs; null means detected from package.json. */
    checkCommand: text("check_command"),
    state: text("state", {
      enum: ["stopped", "starting", "running", "stopping", "archived", "error"],
    })
      .notNull()
      .default("stopped"),
    createdAt: date("created_at").notNull(),
    updatedAt: date("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("project_workspace_name_unique").on(t.workspaceId, t.name),
  ],
);

/** What an agent may do in a project (D-141); no row means nothing. */
export const projectAgentRight = sqliteTable(
  "project_agent_right",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id, { onDelete: "cascade" }),
    right: text("right", { enum: ["read", "edit"] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.agentId] })],
);

/** A reading of a running project's CPU, memory and disk, every minute, kept a week. */
export const projectSample = sqliteTable(
  "project_sample",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    at: date("at").notNull(),
    cpuPercent: real("cpu_percent"),
    memoryBytes: integer("memory_bytes"),
    diskUsedBytes: integer("disk_used_bytes"),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.at] })],
);

/** A session of a project: a thread working in a branch of its own (D-172). */
export const projectSession = sqliteTable(
  "project_session",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .unique()
      .references(() => thread.id, { onDelete: "cascade" }),
    agentMemberId: text("agent_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    createdByMemberId: text("created_by_member_id").references(
      () => member.id,
      {
        onDelete: "set null",
      },
    ),
    /** Null means it works on the current branch, without a worktree. */
    branch: text("branch"),
    baseBranch: text("base_branch").notNull(),
    /** Its working directory in the container. */
    path: text("path").notNull(),
    state: text("state", { enum: ["active", "merged", "closed"] })
      .notNull()
      .default("active"),
    /** The task card it works for; the card keeps its place if the session goes. */
    cardId: text("card_id").references(() => boardCard.id, {
      onDelete: "set null",
    }),
    /** What the session may do without asking (D-176). */
    mode: text("mode", { enum: ["supervised", "edits", "auto", "full"] })
      .notNull()
      .default("supervised"),
    /** Set together when a bare model answers instead of the agent (D-175). */
    responderProvider: text("responder_provider"),
    responderModel: text("responder_model"),
    responderEffort: text("responder_effort", {
      enum: ["low", "medium", "high", "xhigh"],
    }),
    createdAt: date("created_at").notNull(),
    endedAt: date("ended_at"),
  },
  (t) => [
    index("project_session_project_index").on(t.projectId),
    index("project_session_card_index").on(t.cardId),
  ],
);

/** What a space decided for its code conversations: branch, mode, responder. */
export const workspaceCode = sqliteTable("workspace_code", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  settings: text("settings_json", { mode: "json" })
    .$type<CodeSettings>()
    .notNull(),
});
