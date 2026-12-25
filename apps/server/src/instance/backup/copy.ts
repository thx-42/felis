import { createHash, randomUUID } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  copyFile,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import BetterSqlite3 from "better-sqlite3";
import { AppError } from "../../errors.ts";
import {
  type BackupPaths,
  isExcluded,
  isMissing,
  type SavedFile,
} from "./layout.ts";

type Found = { path: string; size: number; mtimeMs: number; mode: number };

/** Every regular file to save; links and sockets are left out. */
export async function listData(dataDir: string): Promise<Found[]> {
  const found: Found[] = [];
  async function walk(folder: string): Promise<void> {
    const entries = await readdir(join(dataDir, folder), {
      withFileTypes: true,
    }).catch((error: unknown) => {
      if (isMissing(error)) return [];
      throw error;
    });
    for (const entry of entries) {
      if (folder === "" && isExcluded(entry.name)) continue;
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) await walk(path);
      if (!entry.isFile()) continue;
      const info = await statOrGone(join(dataDir, path));
      if (info === undefined) continue;
      const { size, mtimeMs, mode } = info;
      found.push({ path, size, mtimeMs, mode: mode & 0o777 });
    }
  }
  await walk("");
  return found;
}

async function statOrGone(path: string) {
  try {
    return await stat(path);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

async function hashOf(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/**
 * Keeps one copy per content. The hash is that of the copy, never of a file
 * that may change meanwhile; gone since it was listed: undefined.
 */
export async function saveFile(
  dataDir: string,
  paths: BackupPaths,
  file: Found,
  before: SavedFile | undefined,
): Promise<SavedFile | undefined> {
  if (
    before !== undefined &&
    before.size === file.size &&
    before.mtimeMs === file.mtimeMs &&
    (await statOrGone(paths.file(before.hash)))?.size === file.size
  ) {
    return { ...file, hash: before.hash };
  }
  const draft = join(paths.temporary, randomUUID());
  try {
    await copyFile(join(dataDir, file.path), draft, constants.COPYFILE_FICLONE);
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  await chmod(draft, 0o600);
  const { size } = await stat(draft);
  const hash = await hashOf(draft);
  const kept = paths.file(hash);
  if ((await statOrGone(kept))?.size === size) {
    await rm(draft, { force: true });
  } else {
    await mkdir(dirname(kept), { recursive: true });
    await rename(draft, kept);
  }
  return { ...file, size, hash };
}

const pagesPerStep = 2_000;

/** SQLite's own online copy, checked, then compressed. */
export async function saveDatabase(
  dataDir: string,
  paths: BackupPaths,
  id: string,
): Promise<number> {
  const draft = join(paths.temporary, `${id}.db`);
  const source = new BetterSqlite3(join(dataDir, "felis.db"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    await source.backup(draft, { progress: () => pagesPerStep });
  } finally {
    source.close();
  }
  await chmod(draft, 0o600);
  assertHealthy(draft);
  const { size } = await stat(draft);
  const packed = `${draft}.gz`;
  await pipeline(
    createReadStream(draft),
    createGzip(),
    createWriteStream(packed, { mode: 0o600 }),
  );
  await rename(packed, paths.database(id));
  await rm(draft, { force: true });
  return size;
}

export function assertHealthy(databaseFile: string): void {
  const copy = new BetterSqlite3(databaseFile, { fileMustExist: true });
  try {
    const result: unknown = copy.pragma("quick_check", { simple: true });
    if (result !== "ok") {
      throw new AppError("BACKUP_DAMAGED", "api:errors.backupDamaged");
    }
  } finally {
    copy.close();
  }
}
