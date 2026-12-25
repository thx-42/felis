import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { extract } from "tar-stream";
import { AppError } from "../../errors.ts";
import { assertHealthy } from "./copy.ts";
import { isMissing } from "./layout.ts";
import { opening } from "./sealed.ts";

const damaged = (cause?: unknown) =>
  new AppError("BACKUP_DAMAGED", "api:errors.backupDamaged", { cause });

/** An entry stays under the folder it is unpacked into. */
function placeOf(folder: string, name: string): string {
  const place = join(folder, name);
  if (!place.startsWith(folder + sep) || name.includes("\0")) throw damaged();
  return place;
}

async function unpack(
  file: string,
  passphrase: string,
  folder: string,
): Promise<void> {
  const { decipher, start, end } = await opening(file, passphrase);
  const archive = extract();
  const reading = pipeline(
    createReadStream(file, { start, end }),
    decipher,
    createGunzip(),
    archive,
  );
  const writing = (async () => {
    for await (const entry of archive) {
      if (entry.header.type !== "file") throw damaged();
      const place = placeOf(folder, entry.header.name);
      await mkdir(dirname(place), { recursive: true, mode: 0o700 });
      await pipeline(
        entry,
        createWriteStream(place, { mode: entry.header.mode ?? 0o600 }),
      );
    }
  })();
  const results = await Promise.allSettled([reading, writing]);
  const failed = results.find((result) => result.status === "rejected");
  if (failed) {
    if (failed.reason instanceof AppError) throw failed.reason;
    // Either end of the file was altered, or the phrase is not the right one.
    throw new AppError("BACKUP_NOT_OPENED", "api:errors.backupNotOpened", {
      cause: failed.reason,
    });
  }
}

/**
 * Puts an export back into an empty data folder, felis stopped. Everything is
 * unpacked aside and checked first: a bad file changes nothing.
 */
export async function restoreExport({
  file,
  passphrase,
  dataDir,
  vaultKey,
}: {
  file: string;
  passphrase: string;
  dataDir: string;
  /** Set by the environment: it wins over the one of the backup. */
  vaultKey: Buffer | undefined;
}): Promise<void> {
  const present = await readdir(dataDir).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  if (present.some((name) => name !== "restore.staging")) {
    throw new AppError("DATA_NOT_EMPTY", "api:errors.backupDataNotEmpty", {
      params: { path: dataDir },
    });
  }
  const staging = join(dataDir, "restore.staging");
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true, mode: 0o700 });
  try {
    await unpack(file, passphrase, staging);
    assertHealthy(join(staging, "felis.db"));
    const key = (await readFile(join(staging, "vault.key"), "utf8")).trim();
    if (vaultKey !== undefined && vaultKey.toString("base64") !== key) {
      throw new AppError("BACKUP_OTHER_KEY", "api:errors.backupOtherKey");
    }
    // The database last: without it, a restore cut short is not an instance.
    const names = (await readdir(staging)).filter(
      (name) => name !== "felis.db",
    );
    for (const name of [...names, "felis.db"]) {
      await rename(join(staging, name), join(dataDir, name));
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
