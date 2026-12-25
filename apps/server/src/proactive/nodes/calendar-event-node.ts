import type { CaldavSensorConfig, WorkflowNode } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../../db/database.ts";
import { sensor } from "../../db/schema.ts";
import { workspaceTimezone } from "../../db/workspace-timezone.ts";
import { AppError } from "../../errors.ts";
import { instantAt } from "../../providers/usage-clock.ts";
import type { createVault } from "../../vault/vault.ts";
import { addEvent, connectionOf } from "../caldav.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";

type CalendarEventNode = Extract<WorkflowNode, { type: "calendar_event" }>;

export type CalendarEventNodeDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  /** The CalDAV writer; tests replace it. */
  addEvent?: typeof addEvent;
};

/** The node's sensor, which must still be a CalDAV one in this workspace. */
function calendarConfig(
  db: Database,
  workspaceId: string,
  sensorId: string,
): CaldavSensorConfig {
  const row = db
    .select()
    .from(sensor)
    .where(and(eq(sensor.id, sensorId), eq(sensor.workspaceId, workspaceId)))
    .get();
  if (row?.config.kind !== "caldav") {
    throw new AppError("NOT_FOUND", "runs:errors.calendarEventNoSensor", {
      params: { sensor: sensorId },
    });
  }
  return row.config;
}

const localTime = /^\d{4}-\d{2}-\d{2}([t ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/i;

/** An hour without a zone is the workspace's own, wherever the server runs. */
function startOf(db: Database, run: NodeRun<CalendarEventNode>): Date {
  const filled = run.fill(run.node.config.start).trim();
  const local = localTime.exec(filled);
  // Read as UTC first, then moved to when the workspace's clock shows it.
  const shown = Date.parse(
    local?.[1] ? `${filled.replace(" ", "T")}Z` : filled,
  );
  const start =
    local && !Number.isNaN(shown)
      ? instantAt(shown, workspaceTimezone(db, run.workspaceId))
      : new Date(shown);
  if (Number.isNaN(start.getTime())) {
    throw new AppError("INVALID_REQUEST", "runs:errors.calendarEventBadStart", {
      params: { start: filled },
    });
  }
  return start;
}

/** Adds an event to a workspace's CalDAV calendar and leaves its uid. */
export async function runCalendarEventNode(
  deps: CalendarEventNodeDeps,
  run: NodeRun<CalendarEventNode>,
): Promise<NodeOutcome> {
  const { config } = run.node;
  const sensorConfig = calendarConfig(deps.db, run.workspaceId, config.sensor);
  const resolve = (ref: string) => deps.vault.resolve(run.workspaceId, ref);
  const write = deps.addEvent ?? addEvent;
  const { uid } = await write(connectionOf(sensorConfig, resolve), {
    title: run.fill(config.title).trim(),
    start: startOf(deps.db, run),
    durationMinutes: config.durationMinutes,
  });
  return { status: "done", output: { uid } };
}
