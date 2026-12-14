import type { Dirent } from "node:fs";
import {
  lstat,
  readdir,
  readFile,
  realpath,
  rm,
  rmdir,
  stat,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { notePathSchema } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { invalid, isNotFound, notFound } from "./note-errors.ts";
import { type ParsedNote, parseNoteContent } from "./note-header.ts";
import {
  assertNoEscapingSymlinks,
  errorCode,
  isOutside,
  noteFilePath,
} from "./note-publish.ts";

const workspaceIdSchema = z.uuid();

export type NoteFile = { path: string; mtimeMs: number };

export type NoteContent = ParsedNote & { mtimeMs: number };

export { exists, invalid, isNotFound, notFound } from "./note-errors.ts";
export { serializeNoteContent } from "./note-header.ts";
export {
  type Expected,
  isOutside,
  noteFilePath,
  writeNoteContent,
} from "./note-publish.ts";

export function titleOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function libraryRoot(dataDir: string, workspaceId: string): string {
  if (!workspaceIdSchema.safeParse(workspaceId).success) {
    throw invalid("noteInvalidWorkspace", { path: workspaceId });
  }
  return join(dataDir, "workspaces", workspaceId, "library");
}

async function readDirectory(directory: string): Promise<Dirent[]> {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch (cause) {
    if (isNotFound(cause)) return [];
    throw invalid("noteListFailed", { directory }, cause);
  }
}

async function collectNoteFiles(
  directory: string,
  prefix: string,
  files: NoteFile[],
): Promise<void> {
  for (const entry of await readDirectory(directory)) {
    if (entry.name.startsWith(".")) continue;
    const child = join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectNoteFiles(child, `${prefix}${entry.name}/`, files);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      const path = `${prefix}${entry.name.slice(0, -3)}`;
      if (!notePathSchema.safeParse(path).success) continue;
      try {
        files.push({ path, mtimeMs: (await stat(child)).mtimeMs });
      } catch (cause) {
        if (!isNotFound(cause)) {
          throw invalid("noteListFailed", { directory }, cause);
        }
      }
    }
  }
}

/** Every Markdown note under the library, with the file's modification time. */
export async function listNoteFiles(
  dataDir: string,
  workspaceId: string,
): Promise<NoteFile[]> {
  const files: NoteFile[] = [];
  await collectNoteFiles(libraryRoot(dataDir, workspaceId), "", files);
  return files.sort((left, right) => {
    return left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
  });
}

async function existingNotePath(
  root: string,
  path: string,
  target: string,
): Promise<string> {
  let rootReal: string;
  let targetReal: string;
  try {
    rootReal = await realpath(root);
  } catch (cause) {
    if (isNotFound(cause)) throw notFound(path, cause);
    throw invalid("noteUnreadable", { path }, cause);
  }
  try {
    targetReal = await realpath(target);
  } catch (cause) {
    if (isNotFound(cause)) throw notFound(path, cause);
    throw invalid("noteUnreadable", { path }, cause);
  }
  if (isOutside(rootReal, targetReal)) {
    throw invalid("noteOutsideLibrary", { path });
  }
  return targetReal;
}

export async function readNoteContent(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<NoteContent> {
  const root = libraryRoot(dataDir, workspaceId);
  const target = noteFilePath(root, path);
  const filePath = await existingNotePath(root, path, target);
  let content: string;
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    [content, info] = await Promise.all([
      readFile(filePath, "utf8"),
      stat(filePath),
    ]);
  } catch (cause) {
    throw invalid("noteUnreadable", { path }, cause);
  }
  return { ...parseNoteContent(content, path), mtimeMs: info.mtimeMs };
}

/** The Markdown body of one note, without its YAML header. */
export async function readNoteBody(
  dataDir: string,
  workspaceId: string,
  path: string,
): Promise<string> {
  return (await readNoteContent(dataDir, workspaceId, path)).body;
}

export async function readExistingHeader(
  root: string,
  path: string,
): Promise<Record<string, unknown>> {
  const filePath = noteFilePath(root, path);
  try {
    const rootReal = await realpath(root);
    const real = await realpath(filePath);
    if (isOutside(rootReal, real)) {
      throw invalid("noteOutsideLibrary", { path });
    }
    return parseNoteContent(await readFile(real, "utf8"), path).header;
  } catch (cause) {
    if (isNotFound(cause)) return {};
    if (cause instanceof AppError) throw cause;
    throw invalid("noteUnreadable", { path }, cause);
  }
}

async function pruneEmptyParents(
  root: string,
  directory: string,
): Promise<void> {
  let current = directory;
  while (current !== root && !isOutside(root, current)) {
    try {
      await rmdir(current);
    } catch (cause) {
      if (isNotFound(cause) || errorCode(cause) === "ENOTEMPTY") return;
      throw invalid("noteDeleteFailed", { path: directory }, cause);
    }
    current = dirname(current);
  }
}

export async function deleteNoteFile(
  root: string,
  path: string,
): Promise<void> {
  const filePath = noteFilePath(root, path);
  try {
    await lstat(filePath);
  } catch (cause) {
    if (isNotFound(cause)) throw notFound(path, cause);
    throw invalid("noteUnreadable", { path }, cause);
  }
  await assertNoEscapingSymlinks(root, filePath);
  try {
    await rm(filePath);
  } catch (cause) {
    if (isNotFound(cause)) throw notFound(path, cause);
    throw invalid("noteDeleteFailed", { path }, cause);
  }
  await pruneEmptyParents(root, dirname(filePath));
}
