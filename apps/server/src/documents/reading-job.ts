import { createHash } from "node:crypto";
import type { DocumentProblem } from "@felis/shared";
import pLimit from "p-limit";
import type { Logger } from "pino";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  type DocumentFile,
  readDocumentFile,
} from "../library/document-files.ts";
import {
  applyDocumentReading,
  completeDocumentExtraction,
  markDocumentDone,
  markDocumentFailed,
  setDocumentStage,
  storedExtraction,
} from "../library/document-reading-store.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { oneAtATime, reuseReading } from "./duplicate-reading.ts";
import { type Extracted, extractText } from "./extract.ts";
import { batchIsFull, holdsForLater } from "./ingestion.ts";
import type { ReadingJob } from "./reading-line.ts";
import { readParts } from "./reading-parts.ts";
import type { ReadingAgent } from "./reading-types.ts";

/** Text extraction and OCR are the machine's own work: a few files at a time. */
const extractions = pLimit(3);

export type ReadingLogger = Pick<Logger, "warn" | "error">;

export type ReadingRuntime = {
  db: Database;
  reader: ReadingAgent;
  logger: ReadingLogger;
  masker: Masker;
  /** Writes the draft a follow-up calls for, once the file is read (D-358). */
  draft?: ((target: LibraryTarget, path: string) => Promise<void>) | undefined;
};

export type ProcessJobDeps = {
  runtime: ReadingRuntime | undefined;
  logger: ReadingLogger;
  releaseWaiting: (
    deps: { db: Database; dataDir: string },
    target: LibraryTarget,
  ) => void;
};

/** The agent reads the text; what stopped it, if anything (D-305). */
async function readAgentNote(
  job: ReadingJob,
  runtime: ReadingRuntime | undefined,
  name: string,
  text: string,
): Promise<DocumentProblem | null> {
  if (text.trim() === "") return "noText";
  if (!runtime) return "noReader";
  setDocumentStage(job.deps, job.target, job.path, "analysis");
  const masked = runtime.masker.mask(text);
  try {
    const outcome = await readParts(runtime.reader, {
      db: job.deps.db,
      dataDir: job.deps.dataDir,
      target: job.target,
      path: job.path,
      name,
      text: masked,
    });
    if (!outcome) return "noReader";
    const { reading } = outcome;
    const document = await applyDocumentReading(
      job.deps,
      job.target,
      job.path,
      {
        ...reading,
        title: reading.title?.trim() || null,
        type: reading.type.trim(),
        summary: reading.summary.trim(),
        text: masked,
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

/** Stores a new file's text; true when its classification waits. */
async function storeText(
  job: ReadingJob,
  runtime: ReadingRuntime | undefined,
  extracted: Extracted,
  fingerprint: string,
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
    fingerprint,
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
    extracted = await extractions(() => extractText(file));
  } catch (error) {
    logger.warn({ err: error, path: job.path }, "document extraction failed");
    const engineOff =
      error instanceof AppError && error.code === "OCR_UNAVAILABLE";
    const problem = engineOff ? "agentFailed" : "damaged";
    await markDocumentFailed(job.deps, job.target, job.path, problem);
    return null;
  }
  if (extracted === null) {
    logger.warn({ path: job.path }, "document type is not readable");
    await markDocumentFailed(job.deps, job.target, job.path, "unreadableType");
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
    await markDocumentFailed(job.deps, job.target, job.path, "missing");
    return;
  }
  const fingerprint = createHash("sha256").update(file.bytes).digest("hex");
  await oneAtATime(`${libraryKey(job.target)}:${fingerprint}`, async () => {
    if (await reuseReading(job, fingerprint)) return;
    await readNewContent(job, file, fingerprint, {
      runtime,
      logger,
      releaseWaiting,
    });
  });
}

async function readNewContent(
  job: ReadingJob,
  file: DocumentFile,
  fingerprint: string,
  { runtime, logger, releaseWaiting }: ProcessJobDeps,
): Promise<void> {
  // A stored text is a restart or a release: only the agent's step runs.
  const stored = storedExtraction(job.deps, job.target, job.path, fingerprint);
  if (!stored) setDocumentStage(job.deps, job.target, job.path, "text");
  const extracted = stored ?? (await extractOrFail(job, logger, file));
  if (!extracted) return;
  if (!stored) {
    let held: boolean;
    try {
      held = await storeText(job, runtime, extracted, fingerprint);
    } catch (error) {
      logger.error(
        { err: error, path: job.path },
        "document text could not be stored",
      );
      await markDocumentFailed(job.deps, job.target, job.path, "damaged");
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
  const problem = await readAgentNote(job, runtime, file.name, extracted.text);
  // No agent at all on this server is no failure to ask about again.
  const askAgain =
    runtime !== undefined &&
    (problem === "agentFailed" || problem === "noReader");
  markDocumentDone(
    job.deps,
    job.target,
    job.path,
    askAgain ? "unclassified" : "read",
    problem,
  );
  if (problem !== null || !runtime?.draft) return;
  try {
    await runtime.draft(job.target, job.path);
  } catch (error) {
    // The person can still ask for it from the proposal.
    logger.warn(
      { err: error, path: job.path },
      "follow-up draft could not be written",
    );
  }
}
