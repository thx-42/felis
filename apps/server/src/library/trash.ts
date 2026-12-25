import type { Dirent } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import type { TrashedNote } from "@felis/shared";
import { z } from "zod";
import { assertNotDocuments } from "./documents-folder.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  exists,
  invalid,
  isNotFound,
  type LibraryTarget,
  libraryRoot,
  noteFilePath,
  notFound,
  readNoteContent,
} from "./note-file.ts";
import { assertNoEscapingSymlinks } from "./note-publish.ts";
import {
  assertTrashEntry,
  moveNoReplace,
  pathIsTaken,
  pruneParents,
  stampOf,
  TRASH_FOLDER,
  TRASH_RETENTION_MS,
  trashEntries,
} from "./trash-files.ts";

/** The notes waiting in the trash, newest deletion first. */
export async function listTrash(
  dataDir: string,
  target: LibraryTarget,
): Promise<TrashedNote[]> {
  const entries = await trashEntries(libraryRoot(dataDir, target));
  return entries.map(({ id, path, title, deletedAt }) => ({
    id,
    path,
    title,
    deletedAt,
  }));
}

/**
 * Moves a note into the library's `.trash` folder, as Obsidian does: gone from
 * the library, still on disk if it has to come back.
 */
export function trashNote(
  dataDir: string,
  target: LibraryTarget,
  path: string,
  now = new Date(),
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    await assertNotDocuments(root, path);
    // Fails first if the note is missing or leads outside the library.
    await readNoteContent(dataDir, target, path);
    let destination = `${join(root, TRASH_FOLDER, ...path.split("/"))} ${stampOf(now)}.md`;
    await assertNoEscapingSymlinks(root, destination);
    // Two deletions of the same path in one millisecond both keep their file.
    for (let offset = 1; await pathIsTaken(destination); offset += 1) {
      destination = `${join(root, TRASH_FOLDER, ...path.split("/"))} ${stampOf(new Date(now.getTime() + offset))}.md`;
      await assertNoEscapingSymlinks(root, destination);
    }
    try {
      await mkdir(dirname(destination), { recursive: true });
    } catch (cause) {
      throw invalid("noteWriteFailed", { path }, cause);
    }
    await rename(noteFilePath(root, path), destination);
  });
}

/** Puts a trashed note back where it came from; refuses to overwrite another note. */
export function restoreTrashNote(
  dataDir: string,
  target: LibraryTarget,
  id: string,
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    const entry = await assertTrashEntry(root, id);
    await assertNotDocuments(root, entry.path);
    const destination = noteFilePath(root, entry.path);
    await assertNoEscapingSymlinks(root, destination);
    if (await pathIsTaken(destination)) throw exists(entry.path);
    try {
      await mkdir(dirname(destination), { recursive: true });
    } catch (cause) {
      throw invalid("noteWriteFailed", { path: entry.path }, cause);
    }
    await moveNoReplace(entry.filePath, destination, entry.path);
    await pruneParents(root, dirname(entry.filePath));
  });
}

/** Removes one trashed note for good. */
export function purgeTrashNote(
  dataDir: string,
  target: LibraryTarget,
  id: string,
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    const entry = await assertTrashEntry(root, id);
    try {
      await rm(entry.filePath);
    } catch (cause) {
      if (isNotFound(cause)) throw notFound(entry.path, cause);
      throw invalid("noteDeleteFailed", { path: entry.path }, cause);
    }
    await pruneParents(root, dirname(entry.filePath));
  });
}

/** Empties the trash of one library. */
export function emptyTrash(
  dataDir: string,
  target: LibraryTarget,
): Promise<void> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    try {
      await rm(join(root, TRASH_FOLDER), { recursive: true, force: true });
    } catch (cause) {
      throw invalid("noteDeleteFailed", { path: TRASH_FOLDER }, cause);
    }
  });
}

/**
 * When this trash started to expire, written at its first sweep. Notes deleted
 * under older versions were kept without a limit: they get the full delay too.
 */
async function expiresSince(root: string, now: Date): Promise<number> {
  const marker = join(root, TRASH_FOLDER, ".expires-since");
  try {
    const at = Date.parse(await readFile(marker, "utf8"));
    if (!Number.isNaN(at)) return at;
  } catch (cause) {
    if (!isNotFound(cause)) throw cause;
  }
  await writeFile(marker, now.toISOString());
  return now.getTime();
}

/** Removes notes deleted before the retention delay in one library. */
export function purgeTargetTrash(
  dataDir: string,
  target: LibraryTarget,
  now = new Date(),
): Promise<number> {
  return changingLibrary(dataDir, target, async () => {
    const root = libraryRoot(dataDir, target);
    const cutoff = now.getTime() - TRASH_RETENTION_MS;
    const entries = await trashEntries(root);
    if (entries.length === 0) return 0;
    if ((await expiresSince(root, now)) > cutoff) return 0;
    let removed = 0;
    for (const entry of entries) {
      if (entry.deletedAtMs > cutoff) continue;
      try {
        await rm(entry.filePath);
      } catch (cause) {
        if (isNotFound(cause)) continue;
        throw invalid("noteDeleteFailed", { path: entry.path }, cause);
      }
      removed += 1;
      await pruneParents(root, dirname(entry.filePath));
    }
    return removed;
  });
}

async function targetsIn(dataDir: string): Promise<LibraryTarget[]> {
  const targets: LibraryTarget[] = [];
  for (const [folderName, kind] of [
    ["workspaces", "workspace"],
    ["agents", "agent"],
  ] as const) {
    let folders: Dirent[];
    try {
      folders = await readdir(join(dataDir, folderName), {
        withFileTypes: true,
      });
    } catch (cause) {
      if (isNotFound(cause)) continue;
      throw cause;
    }
    for (const item of folders) {
      if (!item.isDirectory() || !z.uuid().safeParse(item.name).success) {
        continue;
      }
      targets.push(
        kind === "agent" ? { kind: "agent", id: item.name } : item.name,
      );
    }
  }
  return targets;
}

/** The periodic sweep: removes every trashed note older than thirty days. */
export async function purgeExpiredTrash(
  dataDir: string,
  now = new Date(),
): Promise<number> {
  let removed = 0;
  for (const target of await targetsIn(dataDir)) {
    removed += await purgeTargetTrash(dataDir, target, now);
  }
  return removed;
}
