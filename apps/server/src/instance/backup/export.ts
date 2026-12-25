import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import type { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import type { Logger } from "pino";
import { pack } from "tar-stream";
import type { Backups } from "./backups.ts";
import type { BackupPaths, Snapshot } from "./layout.ts";
import { createSeal, type Seal, sealing } from "./sealed.ts";

const ticketMs = 60_000;

type Entry = { name: string; size: number; mode: number };

async function writeArchive(
  archive: ReturnType<typeof pack>,
  paths: BackupPaths,
  snapshot: Snapshot,
  vaultKey: Buffer,
): Promise<void> {
  const add = (entry: Entry, ...content: [Readable, ...Transform[]]) =>
    pipeline([...content, archive.entry(entry)]);
  // Whatever holds it here, the key goes along: without it no secret opens.
  const key = `${vaultKey.toString("base64")}\n`;
  archive.entry({ name: "vault.key", mode: 0o600 }, key);
  await add(
    { name: "felis.db", size: snapshot.databaseSize, mode: 0o600 },
    createReadStream(paths.database(snapshot.id)),
    createGunzip(),
  );
  for (const { path, size, mode, hash } of snapshot.files) {
    if (path === "vault.key") continue;
    await add({ name: path, size, mode }, createReadStream(paths.file(hash)));
  }
  archive.finalize();
}

/** Encrypted exports, each downloaded once by the account that asked. */
export function createExports({
  backups,
  vaultKey,
  logger,
}: {
  backups: Backups;
  vaultKey: Buffer;
  logger: Pick<Logger, "warn">;
}) {
  const tickets = new Map<
    string,
    { userId: string; seal: Seal; expiresAt: number }
  >();

  return {
    async prepare(userId: string, passphrase: string): Promise<string> {
      for (const [key, { expiresAt }] of tickets) {
        if (expiresAt <= Date.now()) tickets.delete(key);
      }
      // Taken now, so that a problem is told before the download starts.
      await backups.run();
      const seal = await createSeal(passphrase);
      const ticket = randomBytes(24).toString("base64url");
      tickets.set(ticket, { userId, seal, expiresAt: Date.now() + ticketMs });
      return ticket;
    },
    /** Undefined: unknown, used, expired, or someone else's. */
    open(ticket: string, userId: string): Readable | undefined {
      const found = tickets.get(ticket);
      if (found?.userId !== userId) return undefined;
      tickets.delete(ticket);
      if (found.expiresAt <= Date.now()) return undefined;
      const output = sealing(found.seal);
      backups
        .withLast(async (snapshot) => {
          const archive = pack();
          await Promise.all([
            pipeline(archive, createGzip(), output),
            writeArchive(archive, backups.paths, snapshot, vaultKey),
          ]);
        })
        .catch((error: unknown) => {
          // A download cut short, or a file that could not be read.
          logger.warn({ err: error }, "Instance export not finished");
          output.destroy(error instanceof Error ? error : undefined);
        });
      return output;
    },
  };
}

export type Exports = ReturnType<typeof createExports>;
