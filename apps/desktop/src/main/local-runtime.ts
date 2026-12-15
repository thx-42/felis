import { execFile } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { z } from "zod";
import { signedByUs } from "./update/verify.ts";

/** Where a release keeps felis's server for this Mac, and our key to check it. */
export type RuntimeSource = {
  archiveUrl: string;
  signatureUrl: string;
  publicKey: string;
};

export type RuntimeImages = { felis: string; computer: string };

export class RuntimeError extends Error {}

const headers = { "user-agent": "felis-desktop" };
const answerWithinMs = 30_000;
const downloadWithinMs = 30 * 60_000;
const maxArchiveBytes = 2_000_000_000;
const digest = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const imagesSchema = z.object({ felis: digest, computer: digest });
const imagesFile = (root: string) => join(root, ".felis-images.json");

/** The server's entry, inside an unpacked runtime. */
export const serverEntry = (root: string) =>
  join(root, "apps", "server", "src", "main.ts");

/** The image a signed manifest names, never a tag outside local development. */
export function computerImage(
  images: RuntimeImages | undefined,
  fallback?: string,
): string {
  if (images !== undefined) {
    return `ghcr.io/thx-42/felis-computer@${images.computer}`;
  }
  if (fallback === undefined) {
    throw new RuntimeError("no signed manifest names the computer image");
  }
  return fallback;
}

export async function saveRuntimeImages(
  root: string,
  images: RuntimeImages,
): Promise<void> {
  await writeFile(imagesFile(root), JSON.stringify(images), { mode: 0o600 });
}

export async function loadRuntimeImages(
  root: string,
): Promise<RuntimeImages | undefined> {
  let text: string;
  try {
    text = await readFile(imagesFile(root), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  return imagesSchema.parse(JSON.parse(text));
}

async function download(
  url: string,
  file: string,
  onBytes: (done: number, total: number) => void,
): Promise<void> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(downloadWithinMs),
  });
  if (!response.ok || response.body === null) {
    throw new RuntimeError(`HTTP ${response.status} for ${url}`);
  }
  const total = Number(response.headers.get("content-length") ?? 0);
  if (total > maxArchiveBytes) {
    throw new RuntimeError(`the archive at ${url} is too large`);
  }
  let done = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      done += chunk.length;
      if (done > maxArchiveBytes) {
        next(new RuntimeError("the archive is too large"));
        return;
      }
      onBytes(done, total);
      next(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    count,
    createWriteStream(file),
  );
}

/**
 * felis's server for this version of the app, fetched the first time felis
 * runs on this Mac (D-202): checked against our key before it is unpacked.
 * An update fetches the next one ahead, beside the one at work.
 */
export async function installRuntime(
  dir: string,
  version: string,
  source: RuntimeSource,
  onBytes: (done: number, total: number) => void,
): Promise<string> {
  const root = join(dir, version);
  if (existsSync(serverEntry(root))) return root;
  await mkdir(dir, { recursive: true });
  const archive = join(dir, `${version}.tar.gz`);
  const unpacking = join(dir, `${version}.unpacking`);
  await rm(unpacking, { recursive: true, force: true });
  try {
    await download(source.archiveUrl, archive, onBytes);
    const signature = await fetch(source.signatureUrl, {
      headers,
      signal: AbortSignal.timeout(answerWithinMs),
    });
    if (!signature.ok) {
      throw new RuntimeError(`HTTP ${signature.status} for the signature`);
    }
    if (
      !(await signedByUs(archive, await signature.text(), source.publicKey))
    ) {
      throw new RuntimeError("the server archive is not signed by felis");
    }
    await mkdir(unpacking);
    await promisify(execFile)("tar", ["-xzf", archive, "-C", unpacking]);
    if (!existsSync(serverEntry(unpacking))) {
      throw new RuntimeError("the server archive has no server inside");
    }
    await rename(unpacking, root);
  } finally {
    await rm(archive, { force: true });
    await rm(unpacking, { recursive: true, force: true });
  }
  return root;
}

/** Once this version works, the others are of no use. */
export async function removeOtherRuntimes(
  dir: string,
  version: string,
): Promise<void> {
  for (const entry of await readdir(dir)) {
    if (entry !== version) {
      await rm(join(dir, entry), { recursive: true, force: true });
    }
  }
}
