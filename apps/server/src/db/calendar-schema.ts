import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sensor } from "./proactive-schema.ts";
// Only read inside references(): the cycle with schema.ts is harmless.
import { workspace } from "./schema.ts";

const at = (name: string) => integer(name, { mode: "timestamp_ms" });

/** One event read from a CalDAV sensor, kept for the agenda and its triggers. */
export const calendarEntry = sqliteTable(
  "calendar_entry",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    sensorId: text("sensor_id")
      .notNull()
      .references(() => sensor.id, { onDelete: "cascade" }),
    uid: text("uid").notNull(),
    title: text("title").notNull(),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    description: text("description").notNull(),
    /** Set once a workflow was launched from this entry. */
    firedAt: at("fired_at"),
  },
  (t) => [
    uniqueIndex("calendar_entry_sensor_uid_start_unique").on(
      t.sensorId,
      t.uid,
      t.startsAt,
    ),
    index("calendar_entry_starts_index").on(t.startsAt),
    index("calendar_entry_sensor_starts_index").on(t.sensorId, t.startsAt),
    index("calendar_entry_workspace_starts_index").on(
      t.workspaceId,
      t.startsAt,
    ),
  ],
);

/** What already fired: one row per entry, workflow and trigger node. */
export const calendarFire = sqliteTable(
  "calendar_fire",
  {
    entryId: text("entry_id")
      .notNull()
      .references(() => calendarEntry.id, { onDelete: "cascade" }),
    workflowId: text("workflow_id").notNull(),
    nodeId: text("node_id").notNull(),
  },
  (t) => [
    uniqueIndex("calendar_fire_entry_workflow_node_unique").on(
      t.entryId,
      t.workflowId,
      t.nodeId,
    ),
  ],
);
