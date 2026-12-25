import { access, mkdtemp, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import pLimit from "p-limit";
import { createWorker, type Worker } from "tesseract.js";
import { AppError } from "../errors.ts";
import { assertDecodable, enlarged } from "./ocr-scale.ts";

type LanguagePack = {
  code: string;
  gzip: boolean;
  langPath: string;
};

const require = createRequire(import.meta.url);
const LANGUAGE_PACKAGES = ["@tesseract.js-data/fra", "@tesseract.js-data/eng"];

/** A second engine where the machine can take it: each holds about 200 MB. */
const WORKERS = Math.min(2, Math.max(1, availableParallelism() - 2));
/** A stuck engine would hold every file behind it, without a word. */
const IMAGE_TIMEOUT_MS = 90_000;

const engines = pLimit(WORKERS);
/** Engines started and free: one busy or stuck is in no list. */
const free: Worker[] = [];
let languages: Promise<string> | null = null;
const running = new Set<Promise<unknown>>();

async function prepareLanguages(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "felis-ocr-"));
  try {
    for (const name of LANGUAGE_PACKAGES) {
      const pack = require(name) as LanguagePack;
      const file = `${pack.code}.traineddata${pack.gzip ? ".gz" : ""}`;
      const source = join(pack.langPath, file);
      await access(source);
      await symlink(source, join(dir, file));
    }
    return dir;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function startEngine(): Promise<Worker> {
  languages ??= prepareLanguages().catch((error: unknown) => {
    languages = null;
    throw error;
  });
  return createWorker("fra+eng", 1, {
    langPath: await languages,
    gzip: true,
    cacheMethod: "none",
    // Without it, one damaged image throws outside of any promise and stops
    // the whole server; recognize() still rejects, which marks that file only.
    errorHandler: () => undefined,
  });
}

async function readImage(
  engine: Worker,
  bytes: Uint8Array,
  signal: AbortSignal,
): Promise<string> {
  const larger = await enlarged(bytes);
  // Its engine is gone by then: asking it would throw outside of any promise.
  signal.throwIfAborted();
  if (larger) {
    const text = (await engine.recognize(larger)).data.text.trim();
    if (text) return text;
  }
  // Nothing read: the file as it is may still say why (a cut-off image).
  return (await engine.recognize(Buffer.from(bytes))).data.text.trim();
}

/** The clock starts with the engine, not while the image waits for one. */
async function readInTime(
  bytes: Uint8Array,
  timeoutMs: number,
): Promise<string> {
  const engine =
    free.pop() ??
    (await startEngine().catch((cause: unknown) => {
      // Nothing to do with the image: it is read once the engine is back.
      throw new AppError("OCR_UNAVAILABLE", "library:errors.ocrUnavailable", {
        cause,
      });
    }));
  const limit = new AbortController();
  let stuck = false;
  const late = sleep(timeoutMs, undefined, {
    signal: limit.signal,
    ref: false,
  }).then(() => {
    stuck = true;
    throw new Error("OCR took too long on one image");
  });
  try {
    return await Promise.race([readImage(engine, bytes, limit.signal), late]);
  } finally {
    limit.abort();
    // Only the stuck engine goes; the next image starts another.
    if (stuck) await engine.terminate();
    else free.push(engine);
  }
}

/** Reads text from a PNG, JPEG or WebP file, on this machine only. */
export function recognize(
  bytes: Uint8Array,
  timeoutMs = IMAGE_TIMEOUT_MS,
): Promise<string> {
  const run = engines(() => {
    assertDecodable(bytes);
    return readInTime(bytes, timeoutMs);
  });
  const settled = run.catch(() => undefined);
  running.add(settled);
  void settled.then(() => running.delete(settled));
  return run;
}

export async function closeOcr(): Promise<void> {
  await Promise.all(running);
  const dir = languages;
  languages = null;
  try {
    await Promise.all(free.splice(0).map((engine) => engine.terminate()));
  } finally {
    if (dir !== null) await rm(await dir, { recursive: true, force: true });
  }
}
