import type { DocumentParty } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import { z } from "zod";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import {
  type DocumentFile,
  readDocumentFile,
} from "../library/document-files.ts";
import {
  applyDocumentReading,
  completeDocumentExtraction,
  markDocumentDone,
  markDocumentFailed,
  storedExtraction,
} from "../library/document-reading-store.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { type Extracted, extractText } from "./extract.ts";
import { batchIsFull, holdsForLater, takeForReading } from "./ingestion.ts";
import { documentReadingSchema, type ReadingAgent } from "./reading-schema.ts";

type ReadingLogger = Pick<Logger, "warn" | "error">;
const silentLogger: ReadingLogger = {
  warn: () => undefined,
  error: () => undefined,
};

type Configured = {
  db: Database;
  reader: ReadingAgent;
  logger: ReadingLogger;
  masker: Masker;
};

const identityMasker: Masker = { mask: (text) => text };

let configured: Configured | undefined;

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

type Job = {
  deps: { db: Database; dataDir: string };
  target: LibraryTarget;
  path: string;
};

const queue: Job[] = [];
/** Files still waiting in the queue: one being read may be asked for again. */
const queued = new Set<string>();
const jobKey = (job: Job) => `${libraryKey(job.target)}:${job.path}`;
const waiters: Array<() => void> = [];
let draining = false;

function settleWaiters(): void {
  for (const resolve of waiters.splice(0)) resolve();
}

/** True once every queued file has been read and noted; used by tests. */
export function idle(): Promise<void> {
  if (!draining && queue.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    waiters.push(resolve);
  });
}

function runtimeFor(job: Job): Configured | undefined {
  return configured !== undefined && configured.db === job.deps.db
    ? configured
    : undefined;
}

function loggerOf(job: Job): ReadingLogger {
  return runtimeFor(job)?.logger ?? silentLogger;
}

/** Classifies the file; false when it should be asked again later. */
async function readAgentNote(
  job: Job,
  name: string,
  text: string,
): Promise<boolean> {
  const runtime = runtimeFor(job);
  if (!runtime || text.trim() === "") return true;
  try {
    const outcome = await runtime.reader({
      db: job.deps.db,
      dataDir: job.deps.dataDir,
      target: job.target,
      path: job.path,
      name,
      text: text.slice(0, 20_000),
    });
    if (!outcome) return false;
    const parsed = documentReadingSchema.parse(outcome.reading);
    const parties: DocumentParty[] = parsed.parties;
    await applyDocumentReading(job.deps, job.target, job.path, {
      type: parsed.type.trim(),
      date: parsed.date,
      summary: parsed.summary.trim(),
      data: parsed.data,
      parties,
      followUp: parsed.followUp,
      readerMemberId: outcome.readerMemberId,
      masker: runtime.masker,
    });
    return true;
  } catch (error) {
    runtime.logger.warn(
      { err: error, path: job.path },
      "document reading by agent failed; keeping extracted text",
    );
    return false;
  }
}

/** Stores a new file's text; true when its classification waits. */
async function storeText(job: Job, extracted: Extracted): Promise<boolean> {
  const held =
    runtimeFor(job) !== undefined &&
    extracted.text.trim() !== "" &&
    holdsForLater(job.deps.db, job.target);
  await completeDocumentExtraction(
    job.deps,
    job.target,
    job.path,
    extracted,
    held ? "waiting" : "pending",
  );
  return held;
}

async function processJob(job: Job): Promise<void> {
  const logger = loggerOf(job);
  let file: DocumentFile;
  try {
    file = await readDocumentFile(job.deps.dataDir, job.target, job.path);
  } catch (error) {
    logger.warn(
      { err: error, path: job.path },
      "document file could not be opened for reading",
    );
    await markDocumentFailed(job.deps, job.target, job.path);
    return;
  }
  // A stored text is a restart or a release: only the agent's step runs.
  const stored = storedExtraction(job.deps, job.target, job.path);
  const extracted = stored ?? (await extractOrFail(job, file));
  if (!extracted) return;
  if (!stored) {
    let held: boolean;
    try {
      held = await storeText(job, extracted);
    } catch (error) {
      logger.error(
        { err: error, path: job.path },
        "document text could not be stored",
      );
      await markDocumentFailed(job.deps, job.target, job.path);
      return;
    }
    if (held) {
      // The mode may have gone back to automatic while the text was written.
      if (
        !holdsForLater(job.deps.db, job.target) ||
        batchIsFull(job.deps.db, job.target)
      ) {
        releaseDocuments(job.deps, job.target, ["waiting"]);
      }
      return;
    }
  }
  const classified = await readAgentNote(job, file.name, extracted.text);
  const status = classified ? "read" : "unclassified";
  markDocumentDone(job.deps, job.target, job.path, status);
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

/** The file's text, or null once it is marked failed. */
async function extractOrFail(
  job: Job,
  file: DocumentFile,
): Promise<Extracted | null> {
  const logger = loggerOf(job);
  let extracted: Extracted | null;
  try {
    extracted = await extractText(file);
  } catch (error) {
    logger.warn({ err: error, path: job.path }, "document extraction failed");
    await markDocumentFailed(job.deps, job.target, job.path);
    return null;
  }
  if (extracted === null) {
    logger.warn({ path: job.path }, "document type is not readable");
    await markDocumentFailed(job.deps, job.target, job.path);
  }
  return extracted;
}

async function drain(): Promise<void> {
  for (;;) {
    const job = queue.shift();
    if (!job) return;
    queued.delete(jobKey(job));
    try {
      await processJob(job);
    } catch (error) {
      loggerOf(job).error(
        { err: error, path: job.path },
        "document reading job failed",
      );
    }
  }
}

function ensureDrain(): void {
  if (draining) return;
  draining = true;
  void drain()
    .catch((error: unknown) => {
      configured?.logger.error({ err: error }, "document reading queue failed");
    })
    .finally(() => {
      draining = false;
      if (queue.length === 0) settleWaiters();
      else ensureDrain();
    });
}

/** Adds one file to the process-wide queue: a single file is read at a time. */
export function enqueueReading(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
): void {
  const job: Job = { deps, target, path };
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
