import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { documentText } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { writeDocumentHeader } from "../library/document-index.ts";
import { storedDocumentOf } from "../library/document-note.ts";
import {
  completeDocumentExtraction,
  markDocumentDone,
} from "../library/document-reading-store.ts";
import { changingLibrary } from "../library/library-lock.ts";
import { libraryKey, readNoteContent } from "../library/note-file.ts";
import type { ReadingJob } from "./reading-line.ts";

/** What a reading writes on a file's sheet, the same for the same content. */
const readFields = [
  "title",
  "type",
  "date",
  "summary",
  "data",
  "parties",
  "people",
  "classified_by",
] as const;

const turns = new Map<string, Promise<unknown>>();

/** Copies of one content are read one after the other: the first pays. */
export function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const done = (turns.get(key) ?? Promise.resolve()).then(work, work);
  const tail = done
    .catch(() => undefined)
    .finally(() => {
      if (turns.get(key) === tail) turns.delete(key);
    });
  turns.set(key, tail);
  return done;
}

function readCopy(job: ReadingJob, fingerprint: string) {
  return job.deps.db
    .select()
    .from(documentText)
    .where(
      and(
        eq(documentText.libraryKey, libraryKey(job.target)),
        eq(documentText.fingerprint, fingerprint),
        ne(documentText.path, job.path),
        eq(documentText.status, "read"),
        isNull(documentText.problem),
      ),
    )
    .orderBy(asc(documentText.addedAt))
    .get();
}

/** The sheet to copy; null when the file was removed by hand and is still indexed. */
async function sheetOf({ deps, target }: ReadingJob, path: string) {
  try {
    return await readNoteContent(deps.dataDir, target, path);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND")
      return null;
    throw error;
  }
}

/**
 * A new file identical to one already read takes its reading: no model call,
 * no second follow-up. False when there is none to copy, or it was read once.
 */
export async function reuseReading(
  job: ReadingJob,
  fingerprint: string,
): Promise<boolean> {
  const { deps, target, path } = job;
  const original = readCopy(job, fingerprint);
  if (!original?.text || !original.method) return false;
  const mine = await readNoteContent(deps.dataDir, target, path);
  if (storedDocumentOf(path, mine).type !== null) return false;
  const source = await sheetOf(job, original.path);
  if (!source) return false;
  const { text, method, pages } = original;
  await completeDocumentExtraction(
    deps,
    target,
    path,
    { text, method, pages },
    fingerprint,
    "pending",
  );
  await changingLibrary(deps.dataDir, target, async () => {
    const content = await readNoteContent(deps.dataDir, target, path);
    const header: Record<string, unknown> = { ...content.header };
    for (const field of readFields) header[field] = source.header[field];
    const own = storedDocumentOf(path, content);
    // Whoever this copy was already linked to when it was added stays.
    const theirs = storedDocumentOf(original.path, source).people;
    header.people = [...new Set([...own.people, ...theirs])];
    if (own.titleByHuman) header.title = content.header.title;
    await writeDocumentHeader(deps, target, path, { ...content, header });
  });
  markDocumentDone(deps, target, path, "read", null);
  return true;
}
