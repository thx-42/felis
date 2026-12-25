import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readdir, realpath } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { and, eq, or, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { intakeSource } from "../db/intake.ts";
import { MAX_DOCUMENT_BYTES } from "../library/document-errors.ts";
import type { DocumentDeps } from "../library/document-reading-store.ts";
import { scannerDirectory, settings } from "../library/intake-settings.ts";
import { extractText, readableMediaType } from "./extract.ts";
import { isBlankSource, isDamaged, keepText, skipSource } from "./intake.ts";
import { splitScan } from "./scan-split.ts";

const media: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain",
  ".webp": "image/webp",
};
/**
 * The content hash of each scan already read, with the size and dates it had:
 * the folder is looked at every minute, and may hold thousands of scans.
 */
const hashes = new Map<string, { stamp: string; hash: string }>();

function isSettled(db: Database, id: string, hash: string): boolean {
  if (isBlankSource(id, "scanner", hash)) return true;
  return !!db
    .select({ id: intakeSource.externalId })
    .from(intakeSource)
    .where(
      and(
        eq(intakeSource.workspaceId, id),
        eq(intakeSource.origin, "scanner"),
        or(
          eq(intakeSource.externalId, hash),
          sql`${intakeSource.externalId} LIKE ${`${hash}#%`}`,
        ),
      ),
    )
    .get();
}

/** The bytes of a scan that has finished arriving and is not settled yet. */
async function waitingScan(
  path: string,
  settled: (hash: string) => boolean,
): Promise<{ bytes: Buffer; hash: string } | undefined> {
  const handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await handle.stat();
    if (
      !before.isFile() ||
      before.nlink !== 1 ||
      before.size > MAX_DOCUMENT_BYTES ||
      before.mtimeMs > Date.now() - 5000
    )
      return;
    const stamp = [before.ino, before.size, before.mtimeMs, before.ctimeMs]
      .map(String)
      .join(":");
    const seen = hashes.get(path);
    if (seen?.stamp === stamp && settled(seen.hash)) return;
    const bytes = Buffer.alloc(before.size);
    const read = await handle.read(bytes);
    const after = await handle.stat();
    if (
      read.bytesRead !== before.size ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs
    )
      return;
    const hash = createHash("sha256").update(bytes).digest("hex");
    hashes.set(path, { stamp, hash });
    return settled(hash) ? undefined : { bytes, hash };
  } finally {
    await handle.close();
  }
}
export async function collectScanner(
  { db, dataDir }: DocumentDeps,
  id: string,
  logger?: Pick<Logger, "warn">,
) {
  const dir = scannerDirectory(dataDir, id);
  await mkdir(dir, { recursive: true });
  if (
    (await realpath(dir)) !==
    resolve(await realpath(dataDir), "workspaces", id, "scanner")
  )
    return;
  const entries = await readdir(dir, { withFileTypes: true });
  const here = new Set(entries.map((entry) => join(dir, entry.name)));
  for (const path of hashes.keys())
    if (dirname(path) === dir && !here.has(path)) hashes.delete(path);
  let remaining = 5;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const mediaType =
      media[extname(entry.name).toLowerCase()] ?? "application/octet-stream";
    if (!readableMediaType(mediaType, entry.name)) continue;
    let hash: string | undefined;
    try {
      const scan = await waitingScan(join(dir, entry.name), (one) =>
        isSettled(db, id, one),
      );
      if (!scan) continue;
      hash = scan.hash;
      const extracted = await extractText({
        name: entry.name,
        mediaType,
        bytes: scan.bytes,
      });
      const config = settings(db, id)?.config;
      if (!config?.scanner || config.paused) return;
      const parts = splitScan(extracted?.pageTexts ?? []);
      if (parts.length > 1)
        for (const part of parts) {
          const label = `${entry.name} · ${part.from}–${part.to}`;
          keepText(db, id, "scanner", `${hash}#${part.from}`, label, part.text);
        }
      else if (extracted)
        keepText(db, id, "scanner", hash, entry.name, extracted.text, hash);
      if (--remaining === 0) break;
    } catch (error) {
      // A corrected scan has another hash, so it is read again.
      if (hash && isDamaged(error)) skipSource(id, "scanner", hash);
      logger?.warn(
        {
          workspaceId: id,
          error: error instanceof Error ? error.name : "unknown",
        },
        "scanner file could not be read",
      );
    }
  }
}
