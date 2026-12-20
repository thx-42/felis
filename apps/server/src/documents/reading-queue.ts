import { createHash } from "node:crypto";
import type { DocumentProblem } from "@felis/shared";
import type { Logger } from "pino";

import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import {
  type DocumentFile,
  readDocumentFile,
} from "../library/document-files.ts";
import {
  applyDocumentReading,
  completeDocumentExtraction,
  markDocumentFailed,
  markDocumentRead,
  setDocumentStage,
  storedExtraction,
} from "../library/document-reading-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { type Extracted, extractText } from "./extract.ts";
import { finishBatch } from "./reading-findings.ts";
import { type ReadingJob, readingLine } from "./reading-line.ts";

import { readParts } from "./reading-parts.ts";
import type { ReadingAgent } from "./reading-types.ts";

export * from "./reading-types.ts";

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

type Job = ReadingJob;
const queue = readingLine;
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

export function readingRuntime(db: Database): Configured | undefined {
  return configured !== undefined && configured.db === db
    ? configured
    : undefined;
}

function loggerOf(job: Job): ReadingLogger {
  return readingRuntime(job.deps.db)?.logger ?? silentLogger;
}

async function extractJob(file: DocumentFile): Promise<Extracted | null> {
  return extractText({
    bytes: file.bytes,
    mediaType: file.mediaType,
    name: file.name,
  });
}

/** The agent reads the text; what stopped it, if anything (D-305). */
async function readAgentNote(
  job: Job,
  name: string,
  text: string,
): Promise<DocumentProblem | null> {
  const runtime = readingRuntime(job.deps.db);
  if (text.trim() === "") return "noText";
  if (!runtime) return "noReader";
  setDocumentStage(job.deps, job.target, job.path, "analysis");
  try {
    const outcome = await readParts(runtime.reader, {
      db: job.deps.db,
      dataDir: job.deps.dataDir,
      target: job.target,
      path: job.path,
      name,
      text: runtime.masker.mask(text),
    });
    if (!outcome) return "noReader";
    const parsed = outcome.reading;
    const document = await applyDocumentReading(
      job.deps,
      job.target,
      job.path,
      {
        title: parsed.title?.trim() || null,
        type: parsed.type.trim(),
        date: parsed.date,
        summary: parsed.summary.trim(),
        data: parsed.data,
        parties: parsed.parties,
        events: parsed.events,
        text: runtime.masker.mask(text),
        relations: parsed.relations,
        followUp: parsed.followUp,
        readerMemberId: outcome.readerMemberId,
        masker: runtime.masker,
      },
    );
    if (typeof job.target === "string" || job.target.kind === "workspace")
      job.document = document;
    return null;
  } catch (error) {
    runtime.logger.warn(
      { err: error, path: job.path },
      "document reading by agent failed; keeping extracted text",
    );
    return "agentFailed";
  }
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
    await markDocumentFailed(job.deps, job.target, job.path, "missing");
    return;
  }
  // A restart during the agent's reading keeps the text: only that step runs.
  const fingerprint = createHash("sha256").update(file.bytes).digest("hex");
  const stored = storedExtraction(job.deps, job.target, job.path, fingerprint);
  if (!stored) setDocumentStage(job.deps, job.target, job.path, "text");
  const extracted = stored ?? (await extractOrFail(job, file));
  if (!extracted) return;
  if (!stored) {
    try {
      await completeDocumentExtraction(
        job.deps,
        job.target,
        job.path,
        extracted,
        fingerprint,
      );
    } catch (error) {
      logger.error(
        { err: error, path: job.path },
        "document text could not be stored",
      );
      await markDocumentFailed(job.deps, job.target, job.path, "damaged");
      return;
    }
  }
  const problem = await readAgentNote(job, file.name, extracted.text);
  markDocumentRead(job.deps, job.target, job.path, problem);
}

/** The file's text, or null once it is marked failed. */
async function extractOrFail(
  job: Job,
  file: DocumentFile,
): Promise<Extracted | null> {
  const logger = loggerOf(job);
  let extracted: Extracted | null;
  try {
    extracted = await extractJob(file);
  } catch (error) {
    logger.warn({ err: error, path: job.path }, "document extraction failed");
    await markDocumentFailed(job.deps, job.target, job.path, "damaged");
    return null;
  }
  if (extracted === null) {
    logger.warn({ path: job.path }, "document type is not readable");
    await markDocumentFailed(job.deps, job.target, job.path, "unreadableType");
  }
  return extracted;
}

async function drain(): Promise<void> {
  const batch: Job[] = [];
  for (;;) {
    const job = queue.shift();
    if (!job) return;
    try {
      await processJob(job);
    } catch (error) {
      loggerOf(job).error(
        { err: error, path: job.path },
        "document reading job failed",
      );
    }
    try {
      await finishBatch(batch, job);
    } catch (error) {
      loggerOf(job).error(
        { err: error, path: job.path },
        "document findings or dossier alerts could not be posted",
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
  addedBy?: string | null,
): void {
  const job = { deps, target, path, addedBy };
  const next =
    addedBy === undefined
      ? -1
      : queue.findIndex((item) => item.addedBy === undefined);
  if (next < 0) queue.push(job);
  else queue.splice(next, 0, job);
  ensureDrain();
}
