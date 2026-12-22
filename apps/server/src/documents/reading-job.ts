import type { DocumentParty } from "@felis/shared";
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
  markDocumentDone,
  markDocumentFailed,
  storedExtraction,
} from "../library/document-reading-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { type Extracted, extractText } from "./extract.ts";
import { batchIsFull, holdsForLater } from "./ingestion.ts";
import { documentReadingSchema, type ReadingAgent } from "./reading-schema.ts";

export type ReadingLogger = Pick<Logger, "warn" | "error">;

export type ReadingRuntime = {
  db: Database;
  reader: ReadingAgent;
  logger: ReadingLogger;
  masker: Masker;
};

export type ReadingJob = {
  deps: { db: Database; dataDir: string };
  target: LibraryTarget;
  path: string;
};

export type ProcessJobDeps = {
  runtime: ReadingRuntime | undefined;
  logger: ReadingLogger;
  releaseWaiting: (
    deps: { db: Database; dataDir: string },
    target: LibraryTarget,
  ) => void;
};

/** Classifies the file; false when it should be asked again later. */
async function readAgentNote(
  job: ReadingJob,
  runtime: ReadingRuntime | undefined,
  name: string,
  text: string,
): Promise<boolean> {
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
async function storeText(
  job: ReadingJob,
  runtime: ReadingRuntime | undefined,
  extracted: Extracted,
): Promise<boolean> {
  const held =
    runtime !== undefined &&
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

/** The file's text, or null once it is marked failed. */
async function extractOrFail(
  job: ReadingJob,
  logger: ReadingLogger,
  file: DocumentFile,
): Promise<Extracted | null> {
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

/** Extracts text, stores it, and runs the reading agent for one queued file. */
export async function processReadingJob(
  job: ReadingJob,
  { runtime, logger, releaseWaiting }: ProcessJobDeps,
): Promise<void> {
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
  const extracted = stored ?? (await extractOrFail(job, logger, file));
  if (!extracted) return;
  if (!stored) {
    let held: boolean;
    try {
      held = await storeText(job, runtime, extracted);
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
        releaseWaiting(job.deps, job.target);
      }
      return;
    }
  }
  const classified = await readAgentNote(
    job,
    runtime,
    file.name,
    extracted.text,
  );
  const status = classified ? "read" : "unclassified";
  markDocumentDone(job.deps, job.target, job.path, status);
}
