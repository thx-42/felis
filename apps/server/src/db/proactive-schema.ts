import type { SensorConfig } from "@felis/shared";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { member, workspace } from "./schema.ts";

export * from "./representative-schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/**
 * When something must wake up: a workflow's schedule trigger, an agent's
 * heartbeat, or a reminder an agent set for itself.
 */
export const schedule = sqliteTable(
  "schedule",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: [
        "workflow",
        "heartbeat",
        "wakeup",
        "event",
        "event_reminder",
        "card",
      ],
    }).notNull(),
    /** The workflow id, the agent's member id, or the planned event's id. */
    refId: text("ref_id").notNull(),
    /** The trigger node of a workflow. */
    nodeId: text("node_id"),
    /** Five-field cron for a repeating schedule; null for a one-time one. */
    cron: text("cron"),
    /** The IANA time zone the cron is read in. */
    timezone: text("timezone").notNull(),
    /** What the woken side needs, such as a reminder's thread and reason. */
    payload: text("payload_json", { mode: "json" }).$type<
      Record<string, string>
    >(),
    nextAt: at("next_at").notNull(),
    lastAt: at("last_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [
    index("schedule_due").on(t.nextAt),
    index("schedule_ref").on(t.kind, t.refId),
  ],
);

/** An event a human wrote in the agenda, asked of an agent when it starts. */
export const plannedEvent = sqliteTable(
  "planned_event",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    /** Where it takes place: a place or a link; null when not written. */
    location: text("location"),
    /** Members invited besides the author, as a JSON array of member ids. */
    participants: text("participants", { mode: "json" }).$type<string[]>(),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    repeat: text("repeat", {
      enum: ["none", "daily", "weekdays", "weekly", "monthly"],
    }).notNull(),
    /** Its chosen hue, among `eventColors`; null keeps the default one. */
    colorHue: integer("color_hue"),
    /** When to warn its humans before it starts; null reads as none. */
    reminder: text("reminder", {
      enum: ["none", "min10", "hour1", "day1"],
    }),
    agentMemberId: text("agent_member_id").notNull(),
    /** The human who wrote it: the agent answers in their conversation. */
    createdByMemberId: text("created_by_member_id").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("planned_event_workspace").on(t.workspaceId, t.startsAt)],
);

/** A source of outside events: a mailbox, a calendar, a webhook. */
export const sensor = sqliteTable("sensor", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  config: text("config_json", { mode: "json" }).$type<SensorConfig>().notNull(),
  /** Where the last check stopped (a mailbox's UID, a calendar's sync token). */
  state: text("state_json", { mode: "json" }).$type<Record<string, string>>(),
  /** Error code of the last check, when it failed. */
  error: text("error"),
  checkedAt: at("checked_at"),
  createdAt: at("created_at").notNull(),
});

/** Tracks each agent's last idle-review pass so nothing loops across restarts. */
export const idleReviewState = sqliteTable(
  "idle_review_state",
  {
    agentMemberId: text("agent_member_id")
      .primaryKey()
      .references(() => member.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    lastReviewedAt: at("last_reviewed_at"),
    lastResumedThreadId: text("last_resumed_thread_id"),
    lastResumedAt: at("last_resumed_at"),
    /** When the review last offered the active mode in a thread. */
    offeredAt: at("offered_at"),
    /** A human clicked "Don't offer again". */
    offersStoppedAt: at("offers_stopped_at"),
  },
  (t) => [index("idle_review_state_workspace").on(t.workspaceId)],
);
