import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { notePathSchema } from "@felis/shared";
import { AppError } from "../errors.ts";
import {
  documentNotFound,
  documentTooLarge,
  invalidDocument,
  MAX_DOCUMENT_BYTES,
} from "./document-errors.ts";
import {
  isNotFound,
  type LibraryTarget,
  libraryRoot,
  readNoteContent,
  serializeNoteContent,
  writeNoteContent,
} from "./note-file.ts";
import {
  assertNoEscapingSymlinks,
  errorCode,
  isOutside,
} from "./note-publish.ts";

const forbiddenCharacters = /[\\/:*?"<>|#^[\]]/g;

/** A library file: `documents/<name>`, one file directly under documents/. */
export const documentPathSchema = notePathSchema.refine((value) => {
  if (!value.startsWith("documents/")) return false;
  const name = value.slice("documents/".length);
  return name.length > 0 && !name.includes("/");
}, "a document path is documents/<name>");

export function assertDocumentPath(path: string): string {
  const parsed = documentPathSchema.safeParse(path);
  if (!parsed.success) {
    throw invalidDocument("documentInvalidPath", { path });
  }
  return parsed.data;
}

function cleanText(value: string): string {
  return value
    .replace(/\p{Cc}|\p{Cf}/gu, "_")
    .replace(forbiddenCharacters, "_")
    .trim();
}

function splitExtension(name: string): { stem: string; extension: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return { stem: name, extension: "" };
  return {
    stem: name.slice(0, dot),
    extension: cleanText(name.slice(dot + 1)),
  };
}

/** A safe file name: no folder, no traversal, no reserved character. */
export function sanitizeDocumentName(raw: string): string {
  const last = raw.replace(/\\/g, "/").split("/").pop() ?? "";
  const withoutDots = last.replace(/^\.+/, "");
  const { stem, extension } = splitExtension(cleanText(withoutDots));
  const suffix = extension ? `.${extension.slice(0, 16)}` : "";
  // Room is kept for the mark a second file of the same name gets.
  const room = Math.max(1, 91 - suffix.length);
  const safeStem =
    cleanText(stem).replace(/^\.+/, "").slice(0, room).trim() || "document";
  const name = `${safeStem}${suffix}`;
  return documentPathSchema.safeParse(`documents/${name}`).success
    ? name
    : "document";
}

export function assertDocumentSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
    throw documentTooLarge();
  }
}

async function pathIsFree(root: string, name: string): Promise<boolean> {
  const directory = join(root, "documents");
  const candidates = [join(directory, name), join(directory, `${name}.md`)];
  for (const candidate of candidates) {
    try {
      await lstat(candidate);
      return false;
    } catch (cause) {
      if (!isNotFound(cause)) {
        throw invalidDocument("documentWriteFailed", { path: name }, cause);
      }
    }
  }
  return true;
}

const numberedAttempts = 20;

/** The first of `name`, `name-2`… that neither a file nor a note holds. */
export async function freeDocumentName(
  root: string,
  name: string,
): Promise<string> {
  for (let attempt = 0; attempt < numberedAttempts * 2; attempt += 1) {
    const candidate = numberedName(name, attempt);
    if (await pathIsFree(root, candidate)) return candidate;
  }
  throw invalidDocument("documentInvalidName", { name });
}

/** `scan.pdf`, `scan-2.pdf`…, then a random mark: a scanner gives one name to thousands of files. */
function numberedName(name: string, attempt: number): string {
  if (attempt === 0) return name;
  const mark =
    attempt < numberedAttempts ? String(attempt + 1) : randomUUID().slice(0, 8);
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name}-${mark}`;
  return `${name.slice(0, dot)}-${mark}${name.slice(dot)}`;
}

export type CreatedDocumentFile = {
  path: string;
  name: string;
  rawPath: string;
};

/**
 * Writes the raw bytes and an empty companion note under `documents/`, with a
 * sanitized name made unique against files and notes. The caller holds the library.
 */
export async function createDocumentFile(
  dataDir: string,
  target: LibraryTarget,
  input: {
    name: string;
    bytes: Uint8Array;
    header: (name: string) => Record<string, unknown>;
  },
): Promise<CreatedDocumentFile> {
  const root = libraryRoot(dataDir, target);
  const directory = join(root, "documents");
  const base = sanitizeDocumentName(input.name);
  try {
    await mkdir(directory, { recursive: true });
  } catch (cause) {
    throw invalidDocument("documentWriteFailed", { path: base }, cause);
  }
  for (let attempt = 0; attempt < numberedAttempts * 2; attempt += 1) {
    const name = numberedName(base, attempt);
    if (!(await pathIsFree(root, name))) continue;
    const path = `documents/${name}`;
    const rawPath = join(directory, name);
    // A link under the library must not carry the bytes out of it.
    await assertNoEscapingSymlinks(root, rawPath);
    try {
      await writeFile(rawPath, input.bytes, { flag: "wx" });
    } catch (cause) {
      if (errorCode(cause) === "EEXIST") continue;
      throw invalidDocument("documentWriteFailed", { path }, cause);
    }
    try {
      await writeNoteContent(
        root,
        path,
        serializeNoteContent(input.header(name), ""),
        "new",
      );
    } catch (cause) {
      try {
        await rm(rawPath, { force: true });
      } catch (cleanupError) {
        throw new AggregateError([cause, cleanupError]);
      }
      if (errorCode(cause) === "EEXIST") continue;
      if (cause instanceof AppError) throw cause;
      throw invalidDocument("documentWriteFailed", { path }, cause);
    }
    return { path, name, rawPath };
  }
  throw invalidDocument("documentInvalidName", { name: base });
}

export type DocumentFile = {
  bytes: Uint8Array;
  name: string;
  mediaType: string;
};

/** Reads a raw file and its companion note, refusing any escape from the library. */
export async function readDocumentFile(
  dataDir: string,
  target: LibraryTarget,
  path: string,
): Promise<DocumentFile> {
  const safePath = assertDocumentPath(path);
  const root = libraryRoot(dataDir, target);
  const rawPath = join(root, ...safePath.split("/"));
  let rootReal: string;
  let targetReal: string;
  try {
    rootReal = await realpath(root);
  } catch (cause) {
    if (isNotFound(cause)) throw documentNotFound(safePath, cause);
    throw invalidDocument("documentReadFailed", { path: safePath }, cause);
  }
  try {
    targetReal = await realpath(rawPath);
  } catch (cause) {
    if (isNotFound(cause)) throw documentNotFound(safePath, cause);
    throw invalidDocument("documentReadFailed", { path: safePath }, cause);
  }
  if (isOutside(rootReal, targetReal)) {
    throw invalidDocument("documentOutsideLibrary", { path: safePath });
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(targetReal));
  } catch (cause) {
    if (isNotFound(cause)) throw documentNotFound(safePath, cause);
    throw invalidDocument("documentReadFailed", { path: safePath }, cause);
  }
  const content = await readNoteContent(dataDir, target, safePath);
  const header = content.header;
  const name =
    typeof header.file === "string" && header.file !== ""
      ? header.file
      : safePath.slice("documents/".length);
  const mediaType =
    typeof header.media_type === "string" && header.media_type !== ""
      ? header.media_type
      : "application/octet-stream";
  return { bytes, name, mediaType };
}
