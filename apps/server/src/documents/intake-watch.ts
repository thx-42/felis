import { and, eq, gte, sql } from "drizzle-orm";
import type { Logger } from "pino";
import { intake } from "../db/intake.ts";
import { documentText } from "../db/schema.ts";
import { workspaceTimezone, workspaceToday } from "../db/workspace-timezone.ts";
import { localTime } from "../follow-ups/times.ts";
import type { DocumentDeps } from "../library/document-reading-store.ts";
import { priorObservations, recordEvents } from "../library/dossier-store.ts";
import { settings } from "../library/intake-settings.ts";
import { collectRoom } from "./intake.ts";
import { alertManagers } from "./intake-alerts.ts";
import { readParts } from "./reading-parts.ts";
import { quiet, readingRuntime } from "./reading-queue.ts";
import { collectRoomFiles } from "./room-files.ts";
import { collectScanner } from "./scanner.ts";

function pending(db: DocumentDeps["db"], id: string, limit: number) {
  const key = `feed:${id}`;
  const timezone = workspaceTimezone(db, id);
  const start = localTime(workspaceToday(db, id), 0, timezone);
  const used =
    db
      .select({ count: sql<number>`count(*)` })
      .from(documentText)
      .where(
        and(eq(documentText.libraryKey, key), gte(documentText.readAt, start)),
      )
      .get()?.count ?? 0;
  if (used >= limit) return [];
  return db
    .select()
    .from(documentText)
    .where(
      and(eq(documentText.libraryKey, key), eq(documentText.status, "pending")),
    )
    .orderBy(documentText.addedAt)
    .limit(Math.min(5, limit - used))
    .all();
}

async function isolate(
  logger: Pick<Logger, "warn"> | undefined,
  workspaceId: string,
  source: string,
  work: () => Promise<void> | void,
) {
  try {
    await work();
  } catch (error) {
    logger?.warn(
      {
        workspaceId,
        source,
        error: error instanceof Error ? error.name : "unknown",
      },
      "intake source failed",
    );
  }
}

export async function intakeTick(
  deps: DocumentDeps & { logger?: Pick<Logger, "warn"> },
  id: string,
) {
  const { db } = deps;
  const current = settings(db, id)?.config;
  if (!current || current.paused) return;
  const logger = deps.logger ?? readingRuntime(db)?.logger;
  await isolate(logger, id, "room", () => collectRoom(db, id));
  await isolate(logger, id, "room-files", () =>
    collectRoomFiles(deps, id, logger),
  );
  if (current.scanner)
    await isolate(logger, id, "scanner", () =>
      collectScanner(deps, id, logger),
    );
  const runtime = readingRuntime(db);
  if (!runtime) return;
  const rows = pending(db, id, current.dailyLimit);
  try {
    await readRows(deps, id, rows);
  } finally {
    if (rows.length) await alertManagers(deps, id);
  }
}

async function readRows(
  deps: DocumentDeps,
  id: string,
  rows: ReturnType<typeof pending>,
) {
  const { db } = deps;
  const runtime = readingRuntime(db);
  if (!runtime) return;
  const key = `feed:${id}`;
  for (const row of rows) {
    await quiet();
    if (!row.text || settings(db, id)?.config.paused !== false) return;
    const source = and(
      eq(documentText.libraryKey, key),
      eq(documentText.path, row.path),
    );
    if (
      !db.update(documentText).set({ stage: "analysis" }).where(source).run()
        .changes
    )
      continue;
    try {
      const text = runtime.masker.mask(row.text);
      const events =
        priorObservations(db, key, row) ??
        (
          await readParts(runtime.reader, {
            ...deps,
            target: id,
            path: row.path,
            name: row.path.split("/").at(-1) ?? row.path,
            text,
          })
        )?.reading.events;
      if (!events) {
        db.update(documentText).set({ stage: "queued" }).where(source).run();
        return;
      }
      db.transaction(() => {
        if (
          !db
            .update(documentText)
            .set({ stage: "done", status: "read", readAt: new Date() })
            .where(source)
            .run().changes
        )
          return;
        recordEvents(db, key, row.path, events, text);
      });
    } catch (error) {
      db.update(documentText)
        .set({
          stage: "failed",
          status: "failed",
          problem: "agentFailed",
          readAt: new Date(),
        })
        .where(source)
        .run();
      runtime.logger.warn(
        { error: error instanceof Error ? error.name : "unknown" },
        "intake reading failed",
      );
    }
  }
}

export function startIntake(
  deps: DocumentDeps & { logger: Logger; held: () => boolean },
) {
  // One workspace waiting out its provider never holds the others.
  const running = new Set<string>();
  const run = async (workspaceId: string) => {
    if (running.has(workspaceId)) return;
    running.add(workspaceId);
    try {
      await intakeTick(deps, workspaceId);
    } catch (error) {
      deps.logger.warn(
        { workspaceId, error: error instanceof Error ? error.name : "unknown" },
        "intake failed",
      );
    } finally {
      running.delete(workspaceId);
    }
  };
  const tick = () => {
    if (deps.held()) return;
    for (const { workspaceId } of deps.db.select().from(intake).all())
      void run(workspaceId);
  };
  const timer = setInterval(() => {
    try {
      tick();
    } catch (error) {
      deps.logger.error(
        { error: error instanceof Error ? error.name : "unknown" },
        "intake tick failed",
      );
    }
  }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}
