// Writing a note's file: inside the library, whole, and over nothing unseen.
import { randomUUID } from "node:crypto";
import {
  link,
  mkdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { notePathSchema } from "@felis/shared";
import { exists, invalid, isNotFound } from "./note-errors.ts";

export function isOutside(root: string, candidate: string): boolean {
  const path = relative(root, candidate);
  return path === "" || path.startsWith("..") || isAbsolute(path);
}

export function noteFilePath(root: string, path: string): string {
  if (!notePathSchema.safeParse(path).success) {
    throw invalid("noteInvalidPath", { path });
  }
  return `${join(root, ...path.split("/"))}.md`;
}

export async function assertNoEscapingSymlinks(
  root: string,
  filePath: string,
): Promise<void> {
  const rootReal = await realpath(root);
  const path = relative(resolve(root), resolve(filePath));
  if (path.startsWith("..") || isAbsolute(path)) {
    throw invalid("noteOutsideLibrary", { path: filePath });
  }
  let current = root;
  for (const segment of path.split(sep)) {
    current = join(current, segment);
    let real: string;
    try {
      real = await realpath(current);
    } catch (cause) {
      if (isNotFound(cause)) return;
      throw invalid("noteWriteFailed", { path: filePath }, cause);
    }
    if (isOutside(rootReal, real)) {
      throw invalid("noteOutsideLibrary", { path: filePath });
    }
  }
}

async function discardTempFile(
  filePath: string,
  writeError: unknown,
): Promise<unknown> {
  try {
    await rm(filePath, { force: true });
    return writeError;
  } catch (cleanupError) {
    return new AggregateError([writeError, cleanupError]);
  }
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error
    ? String(error.code)
    : undefined;
}

/** Filesystems without hard links, such as some network or USB volumes. */
const noLinks = new Set(["ENOTSUP", "EOPNOTSUPP", "EPERM", "ENOSYS"]);

/** Puts the file in place only if the name is free, whatever its case. */
async function publishNew(
  tempPath: string,
  filePath: string,
  content: string,
): Promise<void> {
  try {
    await link(tempPath, filePath);
  } catch (error) {
    if (!noLinks.has(errorCode(error) ?? "")) throw error;
    await writeFile(filePath, content, { encoding: "utf8", flag: "wx" });
  }
  await rm(tempPath);
}

/** `new` refuses to replace a note; a number, one edited since that instant. */
export type Expected = "new" | number;

/** False when the note changed since `expected`: nothing was written. */
export async function writeNoteContent(
  root: string,
  path: string,
  content: string,
  expected?: Expected,
): Promise<boolean> {
  await mkdir(root, { recursive: true });
  const filePath = noteFilePath(root, path);
  await assertNoEscapingSymlinks(root, filePath);
  const directory = dirname(filePath);
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(tempPath, content, "utf8");
    if (expected === "new") {
      await publishNew(tempPath, filePath, content);
    } else if (
      expected !== undefined &&
      (await stat(filePath)).mtimeMs !== expected
    ) {
      await rm(tempPath);
      return false;
    } else {
      await rename(tempPath, filePath);
    }
    return true;
  } catch (error) {
    const cause = await discardTempFile(tempPath, error);
    if (errorCode(error) === "EEXIST" && expected === "new") {
      throw exists(path, cause);
    }
    throw invalid("noteWriteFailed", { path }, cause);
  }
}
