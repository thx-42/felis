import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { takeForReading } from "./ingestion.ts";
import {
  processReadingJob,
  type ReadingJob,
  type ReadingLogger,
  type ReadingRuntime,
} from "./reading-job.ts";
import type { ReadingAgent } from "./reading-schema.ts";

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
): void {
  configured =
    reader === undefined
      ? undefined
      : {
          db,
          reader,
          logger: logger ?? silentLogger,
          masker: masker ?? identityMasker,
        };
}

const MAX_CONCURRENCY = 4;
const queue: ReadingJob[] = [];
/** Files still waiting in the queue: one being read may be asked for again. */
const queued = new Set<string>();
/** Files currently being processed: never read the same file twice in parallel. */
const active = new Set<string>();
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

function runtimeFor(job: ReadingJob): ReadingRuntime | undefined {
  return configured !== undefined && configured.db === job.deps.db
    ? configured
    : undefined;
}

function loggerOf(job: ReadingJob): ReadingLogger {
  return runtimeFor(job)?.logger ?? silentLogger;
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

function hasEligibleJob(): boolean {
  return queue.some((job) => !active.has(jobKey(job)));
}

function nextJob(): ReadingJob | undefined {
  const index = queue.findIndex((job) => !active.has(jobKey(job)));
  if (index === -1) return undefined;
  const [job] = queue.splice(index, 1);
  if (job) {
    queued.delete(jobKey(job));
    active.add(jobKey(job));
  }
  return job;
}

async function drain(): Promise<void> {
  for (;;) {
    const job = nextJob();
    if (!job) return;
    try {
      await processReadingJob(job, {
        runtime: runtimeFor(job),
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
  }
}

function ensureDrain(): void {
  while (activeWorkers < MAX_CONCURRENCY && hasEligibleJob()) {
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
      });
  }
}

/** Adds one file to the process-wide queue: up to MAX_CONCURRENCY files are read in parallel. */
export function enqueueReading(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
): void {
  const job: ReadingJob = { deps, target, path };
  if (queued.has(jobKey(job))) return;
  queued.add(jobKey(job));
  queue.push(job);
  ensureDrain();
}

const uuidSchema = z.uuid();

function targetOfKey(key: string): LibraryTarget | null {
  if (key.startsWith("agent:")) {
    const id = key.slice("agent:".length);
    return uuidSchema.safeParse(id).success ? { kind: "agent", id } : null;
  }
  return uuidSchema.safeParse(key).success ? key : null;
}

/** At server startup: files left pending by a previous run are read again. */
export async function resumePendingReadings(deps: {
  db: Database;
  dataDir: string;
}): Promise<void> {
  const rows = deps.db
    .select({ libraryKey: documentText.libraryKey, path: documentText.path })
    .from(documentText)
    .where(eq(documentText.status, "pending"))
    .all();
  for (const row of rows) {
    const target = targetOfKey(row.libraryKey);
    if (target !== null) enqueueReading(deps, target, row.path);
  }
}
