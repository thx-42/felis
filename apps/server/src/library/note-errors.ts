import { AppError } from "../errors.ts";

export type NoteErrorKey =
  | "noteInvalidWorkspace"
  | "noteInvalidPath"
  | "noteInvalidAuthor"
  | "noteUnreadable"
  | "noteWriteFailed"
  | "noteUnclosedHeader"
  | "noteInvalidYaml"
  | "noteInvalidHeader"
  | "noteTooLarge"
  | "noteOutsideLibrary"
  | "noteListFailed"
  | "noteDeleteFailed"
  | "noteInDocuments";

export function invalid(
  key: NoteErrorKey,
  params: Record<string, string>,
  cause?: unknown,
): AppError {
  const textKey = `common:errors.${key}` as const;
  return new AppError(
    "NOTE_INVALID",
    textKey,
    cause === undefined ? { params } : { cause, params },
  );
}

export function notFound(path: string, cause?: unknown): AppError {
  return new AppError(
    "NOTE_NOT_FOUND",
    "common:errors.noteNotFound",
    cause === undefined ? { params: { path } } : { cause, params: { path } },
  );
}

export function exists(path: string, cause?: unknown): AppError {
  return new AppError(
    "NOTE_EXISTS",
    "common:errors.noteExists",
    cause === undefined ? { params: { path } } : { cause, params: { path } },
  );
}

export function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/**
 * `documents/` holds the library's files and their companion notes (D-300):
 * a note written, moved or deleted there would break a file.
 */
export function assertNotDocuments(path: string): void {
  const lower = path.toLowerCase();
  if (lower === "documents" || lower.startsWith("documents/")) {
    throw invalid("noteInDocuments", { path });
  }
}
