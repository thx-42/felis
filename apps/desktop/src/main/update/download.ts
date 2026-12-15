import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const downloadWithinMs = 30 * 60_000;
const maxDownloadBytes = 2_000_000_000;
export async function download(url: string, path: string): Promise<void> {
  const response = await fetch(url, {
    headers: { "user-agent": "felis-desktop" },
    signal: AbortSignal.timeout(downloadWithinMs),
  });
  if (!response.ok || response.body === null) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  const total = Number(response.headers.get("content-length") ?? 0);
  if (total > maxDownloadBytes) {
    throw new Error(`the file at ${url} is too large`);
  }
  let done = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      done += chunk.length;
      if (done > maxDownloadBytes) {
        next(new Error("the downloaded file is too large"));
        return;
      }
      next(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    count,
    createWriteStream(path),
  );
}
