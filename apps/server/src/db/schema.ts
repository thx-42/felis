import type { AgentAppearance, IdleDigest } from "@felis/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";
import { channel } from "./room-schema.ts";

export * from "./auth-schema.ts";
export { cliSession } from "./cli-schema.ts";
export { presenceChoice } from "./presence-schema.ts";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull();
export const handle = sqliteTable(
  "handle",
  {
    handle: text("handle").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    agentId: text("agent_id"),
  },
  (t) => [
    check(
      "handle_single_owner",
      sql`((${t.userId} IS NOT NULL) + (${t.agentId} IS NOT NULL)) = 1`,
    ),
  ],
);
export const workspace = sqliteTable("workspace", {
  libraryConfidence: integer("library_confidence").notNull().default(85),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  icon: text("icon").notNull(),
  color: text("color").notNull().default("#7b93ff"),
  /** The cat standing for the workspace, when one was dressed. */
  cat: text("cat", { mode: "json" }).$type<AgentAppearance>(),
  /** Bare file name of the workspace's photo, under `avatars/`. */
  image: text("avatar_path"),
  locale: text("locale").notNull(),
  timezone: text("timezone").notNull(),
  /** Set on a human's own space: theirs alone, listed with no workspace (D-118). */
  ownerUserId: text("owner_user_id")
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});
export const agent = sqliteTable(
  "agent",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    handle: text("handle")
      .notNull()
      .references(() => handle.handle),
    filePath: text("file_path").notNull(),
    /**
     * Set for a personal agent: its human's, in each of their workspaces.
     * `workspaceId` is then its home, where its file and powers are (D-112).
     */
    ownerUserId: text("owner_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    /** Set while the agent is retired: it keeps its messages, nothing else (D-085). */
    retiredAt: integer("retired_at", { mode: "timestamp_ms" }),
    /** Wide image above the profile card, as on Discord. */
    banner: text("banner_path"),
    answersOthers: integer("answers_others", { mode: "boolean" })
      .notNull()
      .default(true),
    /**
     * The workspaces, besides its home, where a personal agent's owner lets it
     * use its tools and computers (D-229); none while null.
     */
    worksIn: text("works_in", { mode: "json" }).$type<string[]>(),
  },
  (t) => [uniqueIndex("agent_handle_unique").on(t.handle)],
);
export const member = sqliteTable(
  "member",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    agentId: text("agent_id"),
    /** The name of a person with no felis account, who talks through the Gateway (D-296). */
    displayName: text("display_name"),
    role: text("role").notNull(),
    /** Shown as « member since » on profile cards. */
    joinedAt: integer("joined_at", { mode: "timestamp_ms" }),
    /** Where a human put the workspace in their rail; unset ones come last. */
    position: integer("position"),
  },
  (t) => [
    // An account, an agent, or a named person without an account (D-296).
    check(
      "member_single_identity",
      sql`((${t.userId} IS NOT NULL) + (${t.agentId} IS NOT NULL)) <= 1 AND (${t.userId} IS NOT NULL OR ${t.agentId} IS NOT NULL OR ${t.displayName} IS NOT NULL)`,
    ),
    uniqueIndex("member_workspace_user_unique").on(t.workspaceId, t.userId),
    uniqueIndex("member_workspace_agent_unique").on(t.workspaceId, t.agentId),
  ],
);
export const thread = sqliteTable(
  "thread",
  {
    id: text("id").primaryKey(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channel.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** What the conversation came to, once asked for (D-215). */
    summary: text("summary"),
    summarizedAt: integer("summarized_at", { mode: "timestamp_ms" }),
    summarizedThrough: text("summarized_through"),
    /** What an idle pass found in the quiet conversation (D-294). */
    digest: text("digest_json", { mode: "json" }).$type<IdleDigest>(),
    /** The last message an idle pass looked at, digested or skipped. */
    digestedMessageId: text("digested_message_id"),
    digestedAt: integer("digested_at", { mode: "timestamp_ms" }),
    /** Its title was chosen, by a person or from what was said (D-216). */
    titled: integer("titled", { mode: "boolean" }).notNull().default(false),
    /** The channel's own conversation; every other row is a thread of it. */
    isMain: integer("is_main", { mode: "boolean" }).notNull().default(false),
    /** Where a thread comes from: a message of another conversation (D-056). */
    parentThreadId: text("parent_thread_id"),
    parentMessageId: text("parent_message_id"),
    /** A fork replaces its origin message instead of following it. */
    forked: integer("forked", { mode: "boolean" }).notNull().default(false),
    createdByMemberId: text("created_by_member_id").notNull(),
    /** Erased as soon as its author leaves it (D-062). */
    temporary: integer("temporary", { mode: "boolean" })
      .notNull()
      .default(false),
    /** When the reader of a temporary thread last said they were there. */
    seenAt: integer("seen_at", { mode: "timestamp_ms" }),
    /** Set on the hidden thread where an agent node of a workflow works. */
    workflowRunId: text("workflow_run_id"),
    /** An agent's own hidden thread, where its heartbeat runs (D-087). */
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** A goal's hidden thread: it stays one once the goal is gone (D-232). */
    forGoal: integer("for_goal", { mode: "boolean" }).notNull().default(false),
    /** Where an artifact is made from its own page: not a private chat (D-241). */
    forArtifact: integer("for_artifact", { mode: "boolean" })
      .notNull()
      .default(false),
    /** A workflow's agent node unticked « with its tools »: it only answers. */
    toolsOff: integer("tools_off", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: createdAt(),
  },
  (t) => [index("thread_channel_index").on(t.channelId)],
);

type UsageJson = Record<string, unknown>;
export const run = sqliteTable(
  "run",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => thread.id, { onDelete: "cascade" }),
    agentMemberId: text("agent_member_id").notNull(),
    status: text("status", {
      enum: ["running", "waiting", "done", "error", "cancelled", "interrupted"],
    }).notNull(),
    providerId: text("provider_id").notNull(),
    model: text("model").notNull(),
    usageJson: text("usage_json", { mode: "json" }).$type<UsageJson>(),
    error: text("error"),
    /** The run's own messages so far (AI SDK `ModelMessage[]`), to resume it. */
    stepsJson: text("steps_json", { mode: "json" })
      .$type<unknown[]>()
      .notNull()
      .default([]),
    /** The human this run works for; none when no human asked (D-226). */
    requesterUserId: text("requester_user_id"),
    /** The same human as a member, even one without an account (D-296). */
    requesterMemberId: text("requester_member_id"),
    /** How much of the run's text already went into messages. */
    postedChars: integer("posted_chars").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    check(
      "run_status_valid",
      sql`${t.status} IN ('running', 'waiting', 'done', 'error', 'cancelled', 'interrupted')`,
    ),
    index("run_thread_index").on(t.threadId),
  ],
);

export const toolCall = sqliteTable(
  "tool_call",
  {
    id: text("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => run.id, { onDelete: "cascade" }),
    threadId: text("thread_id").notNull(),
    /** The id the model gave the call, to send its result back. */
    callId: text("call_id").notNull(),
    parentId: text("parent_id"),
    /** A computer tool, or an MCP server's `<server>__<tool>`. */
    toolName: text("tool_name").notNull(),
    inputJson: text("input_json", { mode: "json" }).$type<unknown>().notNull(),
    summary: text("summary").notNull(),
    /** What authorize() said: the decision journal. */
    verdict: text("verdict", { enum: ["allow", "ask", "deny"] }).notNull(),
    status: text("status", {
      enum: ["pending", "running", "done", "error", "denied"],
    }).notNull(),
    /** Who decided, when a human did. */
    decidedBy: text("decided_by"),
    resultText: text("result_text"),
    displayText: text("display_text"),
    /** An MCP server's own confirmation, while a human has to answer it. */
    confirmation: text("confirmation_json", { mode: "json" }).$type<unknown>(),
    guardReason: text("guard_reason"), // Why the guard doubted it (D-094).
    askFrom: text("ask_from", { enum: ["role"] }), // A yes the asker's role wants (D-297).
    exitCode: integer("exit_code"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("tool_call_thread_index").on(t.threadId, t.id),
    index("tool_call_run_index").on(t.runId),
  ],
);

export const event = sqliteTable(
  "event",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    runId: text("run_id"),
    type: text("type", {
      enum: [
        "run.started",
        "run.text",
        "run.waiting",
        "run.activity",
        "tool.updated",
        "computer.updated",
        "run.finished",
        "run.failed",
        "message.created",
        "message.deleted",
        "goal.changed",
        "thread.created",
      ],
    }).notNull(),
    payloadJson: text("payload_json", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "event_type_valid",
      sql`${t.type} IN ('run.started', 'run.text', 'run.waiting', 'run.activity', 'tool.updated', 'computer.updated', 'run.finished', 'run.failed', 'message.created', 'message.deleted', 'goal.changed', 'thread.created')`,
    ),
    index("event_workspace_seq_index").on(t.workspaceId, t.seq),
    index("event_run_index").on(t.runId),
  ],
);

export * from "./activity-schema.ts";
export * from "./agent-change-schema.ts";
export * from "./artifact-schema.ts";
export * from "./board-schema.ts";
export { calendarEntry, calendarFire } from "./calendar-schema.ts";
export * from "./computer-schema.ts";
export * from "./devtools-schema.ts";
export * from "./gateway-schema.ts";
export * from "./goal-schema.ts";
export * from "./limit-schema.ts";
export * from "./machine-schema.ts";
export { mcpRegistry, mcpServer } from "./mcp-schema.ts";
export * from "./memory-schema.ts";
export { message } from "./message-schema.ts";
export * from "./org-schema.ts";
export * from "./proactive-schema.ts";
export * from "./project-schema.ts";
export { provider, providerSideUsage } from "./provider-schema.ts";
export * from "./push-schema.ts";
export { readMarker } from "./read-schema.ts";
export * from "./room-schema.ts";
export * from "./safe-schema.ts";
export * from "./skill-schema.ts";
export * from "./upload-schema.ts";
export * from "./vault-schema.ts";
export * from "./web-search-schema.ts";
export * from "./workflow-schema.ts";
