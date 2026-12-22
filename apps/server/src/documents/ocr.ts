import { access, mkdtemp, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createScheduler, createWorker, type Scheduler } from "tesseract.js";
import { enlarged } from "./ocr-scale.ts";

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

let schedulerPromise: Promise<Scheduler> | null = null;
let languageDir: string | null = null;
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
    languageDir = dir;
    return dir;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function startScheduler(): Promise<Scheduler> {
  const langPath = await prepareLanguages();
  const scheduler = createScheduler();
  const workers = Array.from({ length: WORKERS }, async () => {
    const worker = await createWorker("fra+eng", 1, {
      langPath,
      gzip: true,
      cacheMethod: "none",
      // Without it, one damaged image throws outside of any promise and stops
      // the whole server; recognize() still rejects, which marks that file only.
      errorHandler: () => undefined,
    });
    scheduler.addWorker(worker);
  });
  try {
    await Promise.all(workers);
  } catch (error) {
    await Promise.allSettled(workers);
    await scheduler.terminate();
    throw error;
  }
  return scheduler;
}

function getScheduler(): Promise<Scheduler> {
  schedulerPromise ??= startScheduler().catch(async (error: unknown) => {
    schedulerPromise = null;
    await removeLanguages();
    throw error;
  });
  return schedulerPromise;
}

async function removeLanguages(): Promise<void> {
  const dir = languageDir;
  languageDir = null;
  if (dir !== null) await rm(dir, { recursive: true, force: true });
}

async function readImage(scheduler: Scheduler, bytes: Uint8Array) {
  const larger = await enlarged(bytes);
  if (larger) {
    const result = await scheduler.addJob("recognize", larger);
    if (result.data.text.trim()) return result;
  }
  // Nothing read: the file as it is may still say why (a cut-off image).
  return scheduler.addJob("recognize", Buffer.from(bytes));
}

/** Reads text from a PNG, JPEG or WebP file, on this machine only. */
export function recognize(bytes: Uint8Array): Promise<string> {
  const run = getScheduler().then(async (scheduler) => {
    const job = readImage(scheduler, bytes);
    const limit = new AbortController();
    const stuck = sleep(IMAGE_TIMEOUT_MS, undefined, {
      signal: limit.signal,
      ref: false,
    }).then(async () => {
      // The engine is dropped with its stuck job; the next image starts one.
      schedulerPromise = null;
      await scheduler.terminate();
      throw new Error("OCR took too long on one image");
    });
    try {
      const result = await Promise.race([job, stuck]);
      return result.data.text.trim();
    } finally {
      limit.abort();
    }
  });
  const settled = run.catch(() => undefined);
  running.add(settled);
  void settled.then(() => running.delete(settled));
  return run;
}

export async function closeOcr(): Promise<void> {
  const pending = schedulerPromise;
  schedulerPromise = null;
  try {
    await Promise.all(running);
    if (pending !== null) await (await pending).terminate();
  } finally {
    await removeLanguages();
  }
}
