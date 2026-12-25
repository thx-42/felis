import type { Dirent } from "node:fs";
import {
  link,
  lstat,
  readdir,
  readFile,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { notePathSchema, type TrashedNote, trashIdSchema } from "@felis/shared";
import { exists, invalid, isNotFound, notFound, titleOf } from "./note-file.ts";
import {
  assertNoEscapingSymlinks,
  errorCode,
  isOutside,
} from "./note-publish.ts";

export const TRASH_FOLDER = ".trash";
/** Notes stay in the trash for thirty days before the periodic sweep removes them. */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const stampPattern = /^(.*) (\d{8}T\d{9})\.md$/;
const noLinks = new Set(["ENOTSUP", "EOPNOTSUPP", "EPERM", "ENOSYS", "EXDEV"]);

export type TrashEntry = TrashedNote & {
  filePath: string;
  deletedAtMs: number;
};

export function stampOf(date: Date): string {
  return date.toISOString().replace(/[-:.]/g, "").slice(0, 18);
}

function stampMs(stamp: string): number | null {
  if (!/^\d{8}T\d{9}$/.test(stamp)) return null;
  const date = Date.UTC(
    Number(stamp.slice(0, 4)),
    Number(stamp.slice(4, 6)) - 1,
    Number(stamp.slice(6, 8)),
    Number(stamp.slice(9, 11)),
    Number(stamp.slice(11, 13)),
    Number(stamp.slice(13, 15)),
    Number(stamp.slice(15, 18)),
  );
  return Number.isNaN(date) ? null : date;
}

function parsedId(id: string): { path: string; stampMs: number | null } {
  const slash = id.lastIndexOf("/");
  const name = id.slice(slash + 1);
  const match = stampPattern.exec(name);
  if (match?.[1] !== undefined && match[2] !== undefined) {
    const stamp = stampMs(match[2]);
    if (stamp !== null) {
      return { path: `${id.slice(0, slash + 1)}${match[1]}`, stampMs: stamp };
    }
  }
  return { path: id.slice(0, -3), stampMs: null };
}

function trashEntryPath(root: string, id: string): string {
  if (!trashIdSchema.safeParse(id).success) {
    throw invalid("noteInvalidPath", { path: id });
  }
  return join(root, TRASH_FOLDER, ...id.split("/"));
}

async function collect(
  directory: string,
  prefix: string,
  entries: TrashEntry[],
): Promise<void> {
  let found: Dirent[];
  try {
    found = await readdir(directory, { withFileTypes: true });
  } catch (cause) {
    if (isNotFound(cause)) return;
    throw invalid("noteListFailed", { directory }, cause);
  }
  for (const item of found) {
    if (item.name.startsWith(".")) continue;
    const id = `${prefix}${item.name}`;
    const filePath = join(directory, item.name);
    if (item.isDirectory()) {
      await collect(filePath, `${id}/`, entries);
      continue;
    }
    if (!item.isFile() || !id.endsWith(".md")) continue;
    const parsed = parsedId(id);
    if (!notePathSchema.safeParse(parsed.path).success) continue;
    let deletedAtMs = parsed.stampMs;
    if (deletedAtMs === null) {
      try {
        deletedAtMs = (await stat(filePath)).mtimeMs;
      } catch (cause) {
        if (isNotFound(cause)) continue;
        throw invalid("noteListFailed", { directory }, cause);
      }
    }
    entries.push({
      id,
      path: parsed.path,
      title: titleOf(parsed.path),
      deletedAt: new Date(deletedAtMs).toISOString(),
      deletedAtMs,
      filePath,
    });
  }
}

/** Every file in a library's trash, newest deletion first. */
export async function trashEntries(root: string): Promise<TrashEntry[]> {
  const directory = join(root, TRASH_FOLDER);
  try {
    const info = await lstat(directory);
    if (!info.isDirectory()) return [];
  } catch (cause) {
    if (isNotFound(cause)) return [];
    throw invalid("noteListFailed", { directory }, cause);
  }
  const entries: TrashEntry[] = [];
  await collect(directory, "", entries);
  return entries.sort(
    (left, right) =>
      right.deletedAtMs - left.deletedAtMs ||
      left.path.localeCompare(right.path),
  );
}

/** One existing trashed note, checked inside the library. */
export async function assertTrashEntry(
  root: string,
  id: string,
): Promise<{ filePath: string; path: string }> {
  const filePath = trashEntryPath(root, id);
  const parsed = parsedId(id);
  if (!notePathSchema.safeParse(parsed.path).success) {
    throw invalid("noteInvalidPath", { path: id });
  }
  let info: Awaited<ReturnType<typeof lstat>>;
  try {
    info = await lstat(filePath);
  } catch (cause) {
    if (isNotFound(cause)) throw notFound(parsed.path, cause);
    throw invalid("noteUnreadable", { path: id }, cause);
  }
  if (!info.isFile()) throw notFound(parsed.path);
  await assertNoEscapingSymlinks(root, filePath);
  return { filePath, path: parsed.path };
}

export async function pathIsTaken(targetPath: string): Promise<boolean> {
  try {
    await lstat(targetPath);
    return true;
  } catch (cause) {
    if (isNotFound(cause)) return false;
    throw cause;
  }
}

/** Moves a file without ever replacing one already at the target path. */
export async function moveNoReplace(
  source: string,
  target: string,
  path: string,
): Promise<void> {
  try {
    await link(source, target);
  } catch (error) {
    if (errorCode(error) === "EEXIST") throw exists(path, error);
    if (!noLinks.has(errorCode(error) ?? "")) {
      throw invalid("noteWriteFailed", { path }, error);
    }
    const content = await readFile(source);
    try {
      await writeFile(target, content, { flag: "wx" });
    } catch (writeError) {
      if (errorCode(writeError) === "EEXIST") throw exists(path, writeError);
      throw invalid("noteWriteFailed", { path }, writeError);
    }
  }
  try {
    await rm(source);
  } catch (cause) {
    if (!isNotFound(cause)) {
      throw invalid("noteDeleteFailed", { path }, cause);
    }
  }
}

export async function pruneParents(
  root: string,
  directory: string,
): Promise<void> {
  const trashRoot = join(root, TRASH_FOLDER);
  let current = directory;
  while (current !== trashRoot && !isOutside(trashRoot, current)) {
    try {
      await rmdir(current);
    } catch (cause) {
      if (isNotFound(cause) || errorCode(cause) === "ENOTEMPTY") return;
      throw invalid("noteDeleteFailed", { path: directory }, cause);
    }
    current = dirname(current);
  }
}
