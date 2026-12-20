import { AppError } from "../errors.ts";
import type { TextKey } from "../i18n/i18n.ts";

export type DocumentErrorKey =
  | "documentInvalidPath"
  | "documentInvalidName"
  | "documentNotFound"
  | "documentOutsideLibrary"
  | "documentNoteInvalid"
  | "documentReadFailed"
  | "documentWriteFailed";

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const MAX_DOCUMENT_MB = 25;

export function invalidDocument(
  key: DocumentErrorKey,
  params: Record<string, string>,
  cause?: unknown,
): AppError {
  const textKey = `library:errors.${key}` as TextKey;
  return new AppError(
    "DOCUMENT_INVALID",
    textKey,
    cause === undefined ? { params } : { cause, params },
  );
}

export function documentNotFound(path: string, cause?: unknown): AppError {
  return new AppError(
    "DOCUMENT_NOT_FOUND",
    "library:errors.documentNotFound",
    cause === undefined ? { params: { path } } : { cause, params: { path } },
  );
}

export function documentTooLarge(): AppError {
  return new AppError("DOCUMENT_TOO_LARGE", "library:errors.documentTooLarge", {
    params: { limit: MAX_DOCUMENT_MB },
  });
}
