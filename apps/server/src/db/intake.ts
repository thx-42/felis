import type { Intake } from "@felis/shared";
import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { workspace } from "./schema.ts";

export const intake = sqliteTable("intake", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  config: text("config", { mode: "json" }).$type<Intake>().notNull(),
  enabledAt: integer("enabled_at", { mode: "timestamp_ms" }).notNull(),
});
export const intakeSource = sqliteTable(
  "intake_source",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => intake.workspaceId, { onDelete: "cascade" }),
    origin: text("origin").notNull(),
    externalId: text("external_id").notNull(),
    path: text("path").notNull(),
    fingerprint: text("fingerprint").notNull(),
    label: text("label").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.origin, t.externalId] }),
    uniqueIndex("intake_path").on(t.workspaceId, t.path),
  ],
);

/** How far the taking back of older mails went, for the mailbox chosen. */
export const intakeBackfill = sqliteTable("intake_backfill", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => intake.workspaceId, { onDelete: "cascade" }),
  sensorId: text("sensor_id").notNull(),
  since: text("since").notNull(),
  cursor: text("cursor"),
  seen: integer("seen").notNull().default(0),
  doneAt: integer("done_at", { mode: "timestamp_ms" }),
});
