import { access, mkdtemp, rm, symlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorker, type Worker } from "tesseract.js";

type LanguagePack = {
  code: string;
  gzip: boolean;
  langPath: string;
};

const require = createRequire(import.meta.url);
const LANGUAGE_PACKAGES = ["@tesseract.js-data/fra", "@tesseract.js-data/eng"];

let workerPromise: Promise<Worker> | null = null;
let languageDir: string | null = null;
let recognizeTail: Promise<void> = Promise.resolve();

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

async function getWorker(): Promise<Worker> {
  if (workerPromise === null) {
    workerPromise = (async () => {
      const langPath = await prepareLanguages();
      return createWorker("fra+eng", 1, {
        langPath,
        gzip: true,
        cacheMethod: "none",
        // Without it, one damaged image throws outside of any promise and stops
        // the whole server; recognize() still rejects, which marks that file only.
        errorHandler: () => undefined,
      });
    })().catch(async (error: unknown) => {
      workerPromise = null;
      const dir = languageDir;
      languageDir = null;
      if (dir !== null) {
        await rm(dir, { recursive: true, force: true });
      }
      throw error;
    });
  }
  return workerPromise;
}

/** Reads text from a PNG, JPEG or WebP file, on this machine only. */
export async function recognize(bytes: Uint8Array): Promise<string> {
  const run = recognizeTail.then(async () => {
    const worker = await getWorker();
    const result = await worker.recognize(Buffer.from(bytes));
    return result.data.text.trim();
  });
  recognizeTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function closeOcr(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  try {
    await recognizeTail;
    if (pending !== null) {
      const worker = await pending;
      await worker.terminate();
    }
  } finally {
    const dir = languageDir;
    languageDir = null;
    if (dir !== null) {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
