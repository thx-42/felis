import { mkdir, readdir, readFile, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { AppError } from "../../errors.ts";
import { listData, saveDatabase, saveFile } from "./copy.ts";
import {
  type BackupPaths,
  isMissing,
  type SavedFile,
  type Snapshot,
  snapshotId,
  snapshotSchema,
  writeJson,
} from "./layout.ts";

const dayMs = 86_400_000;
/** Left free after a backup, so that felis never fills the disk itself. */
const spareBytes = 1024 ** 3;

async function prepare(paths: BackupPaths): Promise<void> {
  await rm(paths.temporary, { recursive: true, force: true });
  for (const folder of [
    paths.root,
    paths.snapshots,
    paths.databases,
    paths.files,
    paths.temporary,
  ]) {
    await mkdir(folder, { recursive: true, mode: 0o700 });
  }
}

/** Oldest first. */
export async function snapshotIds(paths: BackupPaths): Promise<string[]> {
  const names = await readdir(paths.snapshots).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  return names
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .sort();
}

async function readSnapshot(paths: BackupPaths, id: string): Promise<Snapshot> {
  return snapshotSchema.parse(
    JSON.parse(await readFile(paths.snapshot(id), "utf8")),
  );
}

export async function lastSnapshot(
  paths: BackupPaths,
): Promise<Snapshot | undefined> {
  const id = (await snapshotIds(paths)).at(-1);
  return id === undefined ? undefined : readSnapshot(paths, id);
}

export async function takeSnapshot(
  dataDir: string,
  paths: BackupPaths,
  at: Date,
): Promise<Snapshot> {
  await prepare(paths);
  const before = new Map<string, SavedFile>(
    (await lastSnapshot(paths))?.files.map((file) => [file.path, file]),
  );
  const found = await listData(dataDir);
  await assertRoom(
    dataDir,
    found.filter(
      ({ path, size, mtimeMs }) =>
        before.get(path)?.size !== size ||
        before.get(path)?.mtimeMs !== mtimeMs,
    ),
  );
  const id = snapshotId(at);
  // The database first: a file it does not know yet is harmless.
  const databaseSize = await saveDatabase(dataDir, paths, id);
  const files: SavedFile[] = [];
  for (const file of found) {
    const saved = await saveFile(dataDir, paths, file, before.get(file.path));
    if (saved !== undefined) files.push(saved);
  }
  const snapshot = { id, at: at.toISOString(), databaseSize, files };
  await writeJson(paths.snapshot(id), snapshot);
  return snapshot;
}

/** Forgets what is too old, never the last one. */
export async function pruneSnapshots(
  paths: BackupPaths,
  keepDays: number,
  now: Date,
): Promise<void> {
  const ids = await snapshotIds(paths);
  const all = await Promise.all(ids.map((id) => readSnapshot(paths, id)));
  const oldest = now.getTime() - keepDays * dayMs;
  const kept = all.filter(
    (snapshot, index) =>
      index === all.length - 1 || Date.parse(snapshot.at) >= oldest,
  );
  for (const { id } of all.filter((snapshot) => !kept.includes(snapshot))) {
    await rm(paths.snapshot(id), { force: true });
  }
  const databases = new Set(kept.map(({ id }) => `${id}.db.gz`));
  const hashes = new Set(
    kept.flatMap(({ files }) => files.map(({ hash }) => hash)),
  );
  await removeUnless(paths.databases, (name) => databases.has(name));
  for (const folder of await readdir(paths.files)) {
    await removeUnless(join(paths.files, folder), (name) => hashes.has(name));
  }
}

async function removeUnless(
  folder: string,
  keep: (name: string) => boolean,
): Promise<void> {
  for (const name of await readdir(folder)) {
    if (!keep(name)) await rm(join(folder, name), { force: true });
  }
}

async function assertRoom(
  dataDir: string,
  changed: { size: number }[],
): Promise<void> {
  const { bavail, bsize } = await statfs(dataDir);
  const database = await stat(join(dataDir, "felis.db"));
  const needed =
    changed.reduce((total, { size }) => total + size, 0) + database.size * 2;
  if (bavail * bsize < needed + spareBytes) {
    throw new AppError("BACKUP_NO_ROOM", "api:errors.backupNoRoom");
  }
}
