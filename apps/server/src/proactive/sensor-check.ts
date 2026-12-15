import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { sensor } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { SensorRow } from "./sensor-store.ts";

const minuteMs = 60_000;

export const sensorTimeoutMs = 30_000;

export function errorCode(error: unknown): string {
  return error instanceof AppError ? error.code : "INTERNAL";
}

/** Rejects at the deadline without letting the stalled read hold the tick. */
export async function withTimeout<T>(
  task: Promise<T>,
  timeoutMs: number = sensorTimeoutMs,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new AppError("SENSOR_TIMEOUT", "common:errors.sensorTimeout"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([task, deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Whether a sensor's next read has come, from its last one. */
export function isSensorDue(
  row: SensorRow & { config: { everyMinutes: number } },
  now: Date,
): boolean {
  if (row.checkedAt === null) return true;
  return (
    now.getTime() >=
    row.checkedAt.getTime() + row.config.everyMinutes * minuteMs
  );
}

/** Keeps the failed read's code on the sensor, which waits its next turn. */
export function recordSensorFailure(
  deps: { db: Database; logger: Pick<Logger, "error"> },
  row: SensorRow,
  now: Date,
  error: unknown,
  logMessage: string,
): void {
  const code = errorCode(error);
  deps.db
    .update(sensor)
    .set({ checkedAt: now, error: code })
    .where(eq(sensor.id, row.id))
    .run();
  // No error object: its text could carry what the reader was given.
  deps.logger.error(
    { code, sensorId: row.id, workspaceId: row.workspaceId },
    logMessage,
  );
}
