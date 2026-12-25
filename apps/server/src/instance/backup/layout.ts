import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { backupKeepSchema, z } from "@felis/shared";

/**
 * What is not saved: the backups themselves, the live database (copied by
 * SQLite), and what felis writes again or that only concerns this machine.
 */
const excluded = [
  /^backups$/,
  /^restore\./,
  /^felis\.db(-wal|-shm|-journal)?$/,
  /^models-dev\.json$/,
  /^reset\.requested$/,
  /^updates\.json$/,
  /^update-outcome\.json$/,
];

export const isExcluded = (topLevelName: string): boolean =>
  excluded.some((pattern) => pattern.test(topLevelName));

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);

const savedFileSchema = z.object({
  /** Relative to the data folder, with forward slashes. */
  path: z.string().min(1),
  hash: hashSchema,
  size: z.number().int().min(0),
  mtimeMs: z.number(),
  mode: z.number().int(),
});
export type SavedFile = z.infer<typeof savedFileSchema>;

export const snapshotSchema = z.object({
  id: z.string().regex(/^[0-9]{8}T[0-9]{9}Z$/),
  at: z.iso.datetime(),
  databaseSize: z.number().int().min(0),
  files: z.array(savedFileSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const settingsSchema = z.object({
  keepDays: backupKeepSchema.default(7),
  failedAt: z.iso.datetime().nullable().default(null),
});
export type BackupSettings = z.infer<typeof settingsSchema>;

/** Sortable, and usable as a file name everywhere. */
export const snapshotId = (at: Date): string =>
  at.toISOString().replace(/[-:.]/g, "");

export function backupPaths(dataDir: string) {
  const root = join(dataDir, "backups");
  return {
    root,
    settings: join(root, "settings.json"),
    snapshots: join(root, "snapshots"),
    databases: join(root, "db"),
    files: join(root, "files"),
    temporary: join(root, "tmp"),
    snapshot: (id: string) => join(root, "snapshots", `${id}.json`),
    database: (id: string) => join(root, "db", `${id}.db.gz`),
    file: (hash: string) => join(root, "files", hash.slice(0, 2), hash),
  };
}
export type BackupPaths = ReturnType<typeof backupPaths>;

export const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** Written aside, then renamed: read whole or not at all. */
export async function writeJson(path: string, value: unknown): Promise<void> {
  const draft = `${path}.${randomBytes(6).toString("hex")}.new`;
  await writeFile(draft, JSON.stringify(value), { mode: 0o600 });
  await rename(draft, path);
}

export async function readSettings(
  paths: BackupPaths,
): Promise<BackupSettings> {
  try {
    return settingsSchema.parse(
      JSON.parse(await readFile(paths.settings, "utf8")),
    );
  } catch (error) {
    if (isMissing(error)) return settingsSchema.parse({});
    throw error;
  }
}
