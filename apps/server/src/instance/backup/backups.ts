import { mkdir, rm } from "node:fs/promises";
import type { BackupState } from "@felis/shared";
import type { Logger } from "pino";
import {
  type BackupSettings,
  backupPaths,
  readSettings,
  type Snapshot,
  writeJson,
} from "./layout.ts";
import {
  lastSnapshot,
  pruneSnapshots,
  snapshotIds,
  takeSnapshot,
} from "./snapshots.ts";

const hourMs = 3_600_000;

/** At night, or at any hour for the first one and once a night was missed. */
export function isDue(lastAt: Date | undefined, now: Date): boolean {
  if (lastAt === undefined) return true;
  const hour = now.getHours();
  const night = hour >= 3 && hour < 5;
  const age = now.getTime() - lastAt.getTime();
  return (night && age >= 20 * hourMs) || age >= 30 * hourMs;
}

/** The nightly backups of the instance, beside its data (one per night). */
export function createBackups({
  dataDir,
  logger,
  now = () => new Date(),
}: {
  dataDir: string;
  logger: Pick<Logger, "warn" | "info">;
  now?: () => Date;
}) {
  const paths = backupPaths(dataDir);
  let queue: Promise<unknown> = Promise.resolve();

  /** One at a time: a copy, a clean-up and an export never cross. */
  function alone<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }

  async function change(changes: Partial<BackupSettings>): Promise<void> {
    await mkdir(paths.root, { recursive: true, mode: 0o700 });
    await writeJson(paths.settings, {
      ...(await readSettings(paths)),
      ...changes,
    });
  }

  async function run(): Promise<Snapshot> {
    try {
      const snapshot = await takeSnapshot(dataDir, paths, now());
      const { keepDays } = await readSettings(paths);
      await pruneSnapshots(paths, keepDays, now());
      await change({ failedAt: null });
      return snapshot;
    } catch (error) {
      await change({ failedAt: now().toISOString() });
      throw error;
    } finally {
      await rm(paths.temporary, { recursive: true, force: true });
    }
  }

  return {
    paths,
    /** A backup of now, then the clean-up of the old ones. */
    run: () => alone(run),
    /** Runs `work` on the last backup, that nothing removes meanwhile. */
    withLast: (work: (snapshot: Snapshot) => Promise<void>) =>
      alone(async () => work((await lastSnapshot(paths)) ?? (await run()))),
    async runIfDue(): Promise<void> {
      const lastAt = (await lastSnapshot(paths))?.at;
      if (!isDue(lastAt === undefined ? undefined : new Date(lastAt), now()))
        return;
      const { files } = await alone(run);
      logger.info({ files: files.length }, "Instance backed up");
    },
    async state(): Promise<Omit<BackupState, "twoFactor">> {
      const { keepDays, failedAt } = await readSettings(paths);
      const all = await snapshotIds(paths);
      return {
        keepDays,
        failedAt,
        count: all.length,
        lastAt: (await lastSnapshot(paths))?.at ?? null,
      };
    },
    /** Applied at the next backup: a wrong tap deletes nothing at once. */
    keep: (keepDays: BackupSettings["keepDays"]) =>
      alone(() => change({ keepDays })),
  };
}

export type Backups = ReturnType<typeof createBackups>;
