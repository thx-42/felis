import type { DocumentProblem } from "@felis/shared";
import {
  type DocumentParty,
  documentDataSchema,
  documentPartySchema,
} from "@felis/shared";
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
  markDocumentFailed,
  markDocumentRead,
  setDocumentStage,
  storedExtraction,
} from "../library/document-reading-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { type Extracted, extractText } from "./extract.ts";
import { type ReadingJob, readingLine } from "./reading-line.ts";

/** What the reading agent returns for a file: checked before writing the note. */
export const documentReadingSchema = z.object({
  type: z.string().min(1).max(80),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  summary: z.string().min(1).max(1000),
  data: z.array(documentDataSchema).max(50),
  parties: z.array(documentPartySchema).max(10),
  followUp: z
    .object({
      title: z.string().min(1).max(200),
      due: z.iso.date().nullable(),
      dueConfidence: z.number().int().min(0).max(100),
      replyTo: z.email().nullable(),
      replyConfidence: z.number().int().min(0).max(100),
    })
    .nullable(),
});
export type DocumentReading = z.infer<typeof documentReadingSchema>;

export type ReadingOutcome = {
  reading: DocumentReading;
  readerMemberId: string;
};

export type ReadingAgent = (input: {
  db: Database;
  dataDir: string;
  target: LibraryTarget;
  path: string;
  name: string;
  text: string;
}) => Promise<ReadingOutcome | null>;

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

function runtimeFor(job: Job): Configured | undefined {
  return configured !== undefined && configured.db === job.deps.db
    ? configured
    : undefined;
}

function loggerOf(job: Job): ReadingLogger {
  return runtimeFor(job)?.logger ?? silentLogger;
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
  const runtime = runtimeFor(job);
  if (text.trim() === "") return "noText";
  if (!runtime) return "noReader";
  setDocumentStage(job.deps, job.target, job.path, "analysis");
  try {
    const outcome = await runtime.reader({
      db: job.deps.db,
      dataDir: job.deps.dataDir,
      target: job.target,
      path: job.path,
      name,
      text: text.slice(0, 20_000),
    });
    if (!outcome) return "noReader";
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
  const stored = storedExtraction(job.deps, job.target, job.path);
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
  queue.push({ deps, target, path });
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
