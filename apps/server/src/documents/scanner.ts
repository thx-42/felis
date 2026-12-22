import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readdir, realpath } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { and, eq, or, sql } from "drizzle-orm";
import type { Logger } from "pino";
import { intakeSource } from "../db/intake.ts";
import { MAX_DOCUMENT_BYTES } from "../library/document-errors.ts";
import type { DocumentDeps } from "../library/document-reading-store.ts";
import { scannerDirectory, settings } from "../library/intake-settings.ts";
import { extractText, readableMediaType } from "./extract.ts";
import { isBlankSource, keepText } from "./intake.ts";
import { splitScan } from "./scan-split.ts";

const media: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".txt": "text/plain",
  ".webp": "image/webp",
};
async function stableBytes(path: string) {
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
    const bytes = Buffer.alloc(before.size);
    const read = await handle.read(bytes);
    const after = await handle.stat();
    if (
      read.bytesRead === before.size &&
      before.size === after.size &&
      before.mtimeMs === after.mtimeMs
    )
      return bytes;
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
  let remaining = 5;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const mediaType =
      media[extname(entry.name).toLowerCase()] ?? "application/octet-stream";
    if (!readableMediaType(mediaType, entry.name)) continue;
    try {
      const bytes = await stableBytes(join(dir, entry.name));
      if (!bytes) continue;
      const hash = createHash("sha256").update(bytes).digest("hex");
      const known = db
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
      if (known || isBlankSource(id, "scanner", hash)) continue;
      const extracted = await extractText({
        name: entry.name,
        mediaType,
        bytes,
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
      // One unreadable scan stays untracked, so a corrected file is tried again.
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
