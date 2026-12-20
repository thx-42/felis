import { readFile } from "node:fs/promises";
import { modelHistory } from "../chat/lineage.ts";
import { readMentions } from "../chat/mentions.ts";
import { uploadPath, uploadRows } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";

/** An image a message joined, as the models receive it (tranche 8). */
export type JoinedImage = {
  name: string;
  mediaType: string;
  /** On the server's disk: what Codex reads. */
  path: string;
  data: Uint8Array;
};

/** What every model that reads images accepts. */
export const imageTypes = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
];

/** Only the thread's last images are sent: they cost many tokens. */
const imagesMax = 4;
const imageBytesMax = 5 * 1024 * 1024;

export function isModelImage(row: { mediaType: string; size: number }) {
  return imageTypes.includes(row.mediaType) && row.size <= imageBytesMax;
}

/** The images the thread's messages joined, the last ones, by message id. */
export async function joinedImages(
  where: { db: Database; dataDir?: string | undefined },
  threadId: string,
): Promise<Map<string, JoinedImage[]>> {
  const found = new Map<string, JoinedImage[]>();
  const { dataDir } = where;
  if (dataDir === undefined) return found;
  const wanted: { messageId: string; ids: string[] }[] = [];
  for (const row of modelHistory(where.db, threadId).rows) {
    const { files } = readMentions(row.mentions);
    if (files.length > 0) wanted.push({ messageId: row.id, ids: files });
  }
  let left = imagesMax;
  for (const { messageId, ids } of wanted.reverse()) {
    const rows = uploadRows(where.db, ids).filter(isModelImage);
    const kept = rows.slice(-left);
    if (kept.length === 0) continue;
    left -= kept.length;
    const images = await Promise.all(
      kept.map(async (row) => {
        const path = uploadPath(dataDir, row);
        const { name, mediaType } = row;
        return { name, mediaType, path, data: await readFile(path) };
      }),
    );
    found.set(messageId, images);
    if (left <= 0) break;
  }
  return found;
}
