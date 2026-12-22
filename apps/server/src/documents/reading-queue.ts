import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { takeForReading } from "./ingestion.ts";
import { isPaused, onPauseChange } from "./provider-pause.ts";
import { finishBatch } from "./reading-findings.ts";
import {
  processReadingJob,
  type ReadingLogger,
  type ReadingRuntime,
} from "./reading-job.ts";
import { type ReadingJob, readingLine } from "./reading-line.ts";
import type { ReadingAgent } from "./reading-types.ts";

export * from "./reading-types.ts";

const silentLogger: ReadingLogger = {
  warn: () => undefined,
  error: () => undefined,
};

const identityMasker: Masker = { mask: (text) => text };

let configured: ReadingRuntime | undefined;

/** Registers the agent that reads new files for one server, with its logger. */
export function configureReading(
  db: Database,
  reader: ReadingAgent | undefined,
  logger?: ReadingLogger,
  masker?: Masker,
  draft?: ReadingRuntime["draft"],
): void {
  configured =
    reader === undefined
      ? undefined
      : {
          db,
          reader,
          logger: logger ?? silentLogger,
          masker: masker ?? identityMasker,
          draft,
        };
}

/** Mostly waiting on the model; extraction has its own, lower, limit. */
const MAX_CONCURRENCY = 10;
const queue = readingLine;
/** Files still waiting in the queue: one being read may be asked for again. */
const queued = new Set<string>();
/** Files currently being processed: never read the same file twice in parallel. */
const active = new Map<string, ReadingJob>();
/** Files read whose findings wait for the rest of what came with them. */
const batch: ReadingJob[] = [];
const jobKey = (job: ReadingJob) => `${libraryKey(job.target)}:${job.path}`;
const waiters: Array<() => void> = [];
let activeWorkers = 0;

function settleWaiters(): void {
  for (const resolve of waiters.splice(0)) resolve();
}

/** True once every queued file has been read and noted; used by tests. */
export function idle(): Promise<void> {
  if (activeWorkers === 0 && queue.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    waiters.push(resolve);
  });
}

const quietWaiters: Array<() => void> = [];

function isBusy(): boolean {
  return (
    hasEligibleJob() || [...active.values()].some((job) => !pausedJob(job))
  );
}

/** True once nothing is read now: files waiting out a provider do not count. */
export async function quiet(): Promise<void> {
  while (isBusy())
    await new Promise<void>((resolve) => {
      quietWaiters.push(resolve);
    });
}

function wakeQuiet(): void {
  for (const resolve of quietWaiters.splice(0)) resolve();
}

export function readingRuntime(db: Database): ReadingRuntime | undefined {
  return configured !== undefined && configured.db === db
    ? configured
    : undefined;
}

function loggerOf(job: ReadingJob): ReadingLogger {
  return readingRuntime(job.deps.db)?.logger ?? silentLogger;
}

/** Classifies the files held in one library, oldest first. */
export function releaseDocuments(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  statuses: ("waiting" | "unclassified")[],
): void {
  for (const path of takeForReading(deps.db, target, statuses)) {
    enqueueReading(deps, target, path);
  }
}

const pausedJob = (job: ReadingJob) => isPaused(libraryKey(job.target));

function isEligible(job: ReadingJob): boolean {
  return !active.has(jobKey(job)) && !pausedJob(job);
}

/** A file waiting out its provider leaves its place to another library's. */
function hasFreePlace(): boolean {
  let busy = 0;
  for (const job of active.values()) if (!pausedJob(job)) busy += 1;
  return busy < MAX_CONCURRENCY;
}

function hasEligibleJob(): boolean {
  return queue.some(isEligible);
}

function nextJob(): ReadingJob | undefined {
  const index = hasFreePlace() ? queue.findIndex(isEligible) : -1;
  if (index === -1) return undefined;
  const [job] = queue.splice(index, 1);
  if (job) {
    queued.delete(jobKey(job));
    active.set(jobKey(job), job);
  }
  return job;
}

async function drain(): Promise<void> {
  for (;;) {
    const job = nextJob();
    if (!job) return;
    try {
      await processReadingJob(job, {
        runtime: readingRuntime(job.deps.db),
        logger: loggerOf(job),
        releaseWaiting: (deps, target) =>
          releaseDocuments(deps, target, ["waiting"]),
      });
    } catch (error) {
      loggerOf(job).error(
        { err: error, path: job.path },
        "document reading job failed",
      );
    } finally {
      active.delete(jobKey(job));
    }
    try {
      await finishBatch(batch, job, [...queue, ...active.values()]);
    } catch (error) {
      loggerOf(job).error(
        { err: error, path: job.path },
        "document findings or dossier alerts could not be posted",
      );
    }
  }
}

function ensureDrain(): void {
  while (hasFreePlace() && hasEligibleJob()) {
    activeWorkers += 1;
    void drain()
      .catch((error: unknown) => {
        configured?.logger.error(
          { err: error },
          "document reading queue failed",
        );
      })
      .finally(() => {
        activeWorkers -= 1;
        if (activeWorkers === 0 && queue.length === 0) settleWaiters();
        else if (hasEligibleJob()) ensureDrain();
        wakeQuiet();
      });
  }
}

onPauseChange(() => {
  ensureDrain();
  wakeQuiet();
});

/**
 * Adds one file to the process-wide queue: up to MAX_CONCURRENCY files are read
 * in parallel. A file someone just added goes before those read again.
 */
export function enqueueReading(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
  addedBy?: string | null,
): void {
  const job: ReadingJob = { deps, target, path, addedBy };
  if (queued.has(jobKey(job))) return;
  queued.add(jobKey(job));
  const next =
    addedBy === undefined
      ? -1
      : queue.findIndex((item) => item.addedBy === undefined);
  if (next < 0) queue.push(job);
  else queue.splice(next, 0, job);
  ensureDrain();
}
