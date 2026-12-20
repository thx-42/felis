import { join } from "node:path";
import { type Intake, intakeSchema, intakeViewSchema } from "@felis/shared";
import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { intake, intakeBackfill, intakeSource } from "../db/intake.ts";
import { channel, documentText, sensor } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { DocumentDeps } from "./document-reading-store.ts";

export const scannerDirectory = (dataDir: string, id: string) =>
  join(dataDir, "workspaces", id, "scanner");
export const publicRoom = and(
  eq(channel.kind, "room"),
  eq(channel.restricted, false),
  isNull(channel.projectId),
);

export function settings(db: Database, id: string) {
  const row = db.select().from(intake).where(eq(intake.workspaceId, id)).get();
  if (!row) return;
  return { ...row, config: intakeSchema.parse(row.config) };
}

/** How far the taking back of older mails went, for the current choice. */
function backfillView(db: Database, id: string, config: Intake) {
  const row = db
    .select()
    .from(intakeBackfill)
    .where(eq(intakeBackfill.workspaceId, id))
    .get();
  if (!config.mailSince || config.mail === "off") return null;
  const current =
    row?.sensorId === config.sensorId && row.since === config.mailSince;
  return {
    since: config.mailSince,
    seen: current ? row.seen : 0,
    done: current && row.doneAt !== null,
  };
}

export function intakeView({ db, dataDir }: DocumentDeps, id: string) {
  const config = settings(db, id)?.config ?? {
    scanner: false,
    mail: "off",
    sensorId: null,
    roomId: null,
    paused: false,
    dailyLimit: 20,
    mailSince: null,
  };
  const rooms = db
    .select()
    .from(channel)
    .where(and(eq(channel.workspaceId, id), publicRoom))
    .all()
    .map((row) => ({ id: row.id, name: row.name ?? row.id }));
  const sensors = db
    .select()
    .from(sensor)
    .where(eq(sensor.workspaceId, id))
    .all()
    .filter((s) => ["imap", "gmail"].includes(s.config.kind))
    .map(({ id, name }) => ({ id, name }));
  const counts = db
    .select({ stage: documentText.stage, n: sql<number>`count(*)` })
    .from(documentText)
    .where(eq(documentText.libraryKey, `feed:${id}`))
    .groupBy(documentText.stage)
    .all();
  const count = (stage: string) =>
    counts.find((c) => c.stage === stage)?.n ?? 0;
  return intakeViewSchema.parse({
    config,
    backfill: backfillView(db, id, config),
    rooms,
    sensors,
    directory: scannerDirectory(dataDir, id),
    imported: count("done"),
    pending: count("queued") + count("analysis"),
    failed: count("failed") + count("textOnly"),
  });
}

export function updateIntake(deps: DocumentDeps, id: string, config: Intake) {
  const { db } = deps;
  const { rooms, sensors } = intakeView(deps, id);
  if (
    (config.roomId && !rooms.some((r) => r.id === config.roomId)) ||
    (config.mail !== "off" && !sensors.some((s) => s.id === config.sensorId))
  )
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  const previous = settings(db, id);
  const enabledAt =
    previous?.config.roomId === config.roomId ? previous.enabledAt : new Date();
  const keep = ["none"];
  if (config.scanner) keep.push("scanner");
  if (config.roomId) keep.push(`room:${config.roomId}`);
  if (config.mail !== "off") keep.push(`mail:${config.sensorId}`);
  db.transaction(() => {
    db.insert(intake)
      .values({ workspaceId: id, config, enabledAt })
      .onConflictDoUpdate({
        target: intake.workspaceId,
        set: { config, enabledAt },
      })
      .run();
    db.delete(intakeSource)
      .where(
        and(
          eq(intakeSource.workspaceId, id),
          notInArray(intakeSource.origin, keep),
        ),
      )
      .run();
  });
  return intakeView(deps, id);
}
