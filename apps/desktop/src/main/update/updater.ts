import { execFile } from "node:child_process";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { UpdateState } from "@felis/shared";
import { app } from "electron";
import { z } from "zod";
import { logger } from "../log.ts";
import { updateKey } from "./key.ts";
import { releasesUrl, type Update, updateIn } from "./release.ts";
import { signedByUs } from "./verify.ts";

const run = promisify(execFile);
const firstCheckMs = 30_000;
const everyMs = 6 * 60 * 60_000;
const settingsSchema = z.object({ auto: z.boolean() });

async function download(url: string, path: string): Promise<void> {
  const response = await fetch(url, {
    headers: { "user-agent": "felis-desktop" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  await writeFile(path, Buffer.from(await response.arrayBuffer()));
}

/** Updates from our GitHub releases, checked before anything is installed (D-199). */
export class Updater {
  readonly #dir: string;
  readonly #key = updateKey();
  readonly #onChange: (state: UpdateState) => void;
  #auto = true;
  #next: (Update & { state: "downloading" | "ready" | "failed" }) | undefined;
  #staged: string | undefined;

  constructor(dir: string, onChange: (state: UpdateState) => void) {
    this.#dir = dir;
    this.#onChange = onChange;
  }

  state(): UpdateState {
    const next = this.#next;
    return {
      current: app.getVersion(),
      arch: process.arch,
      updatable: this.#key !== undefined && app.isPackaged,
      auto: this.#auto,
      next:
        next === undefined
          ? null
          : { version: next.version, notes: next.notes, state: next.state },
    };
  }

  async start(): Promise<void> {
    const saved = await readFile(
      join(this.#dir, "settings.json"),
      "utf8",
    ).catch((error: unknown) => {
      // No settings yet: updates install by themselves.
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return undefined;
      }
      throw error;
    });
    if (saved !== undefined)
      this.#auto = settingsSchema.parse(JSON.parse(saved)).auto;
    if (!this.state().updatable) return;
    const check = () =>
      void this.check().catch((error: unknown) =>
        logger.warn({ err: error }, "update check failed"),
      );
    setTimeout(check, firstCheckMs).unref();
    setInterval(check, everyMs).unref();
  }

  async setAuto(auto: boolean): Promise<UpdateState> {
    this.#auto = auto;
    await mkdir(this.#dir, { recursive: true });
    await writeFile(join(this.#dir, "settings.json"), JSON.stringify({ auto }));
    return this.#changed();
  }

  async check(): Promise<void> {
    const key = this.#key;
    if (key === undefined || this.#next?.state === "downloading") return;
    const response = await fetch(releasesUrl, {
      headers: { "user-agent": "felis-desktop" },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const update = updateIn(
      await response.json(),
      app.getVersion(),
      process.arch,
    );
    if (update === undefined || this.#next?.version === update.version) return;
    this.#next = { ...update, state: "downloading" };
    this.#changed();
    try {
      this.#staged = await this.#fetchAndCheck(update, key);
      this.#next.state = "ready";
    } catch (error) {
      logger.warn({ err: error, version: update.version }, "update refused");
      this.#next.state = "failed";
    }
    this.#changed();
  }

  /** Downloads, checks the signature, unpacks aside: nothing is replaced yet. */
  async #fetchAndCheck(update: Update, key: string): Promise<string> {
    const folder = join(this.#dir, update.version);
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    const archive = join(folder, "felis.zip");
    await download(update.archiveUrl, archive);
    await download(update.signatureUrl, `${archive}.sig`);
    const signature = await readFile(`${archive}.sig`, "utf8");
    if (!(await signedByUs(archive, signature, key))) {
      throw new Error("the archive is not signed by felis's key");
    }
    await run("ditto", ["-x", "-k", archive, join(folder, "app")]);
    await rm(archive, { force: true });
    return join(folder, "app", "felis.app");
  }

  /** Swaps the app bundle for the checked one; it runs at the next start. */
  async install(relaunch: boolean): Promise<void> {
    const staged = this.#staged;
    if (staged === undefined || this.#next?.state !== "ready") return;
    const bundle = resolve(app.getPath("exe"), "..", "..", "..");
    if (!bundle.endsWith(".app")) return;
    const old = `${bundle}.old`;
    await rm(old, { recursive: true, force: true });
    await rename(bundle, old);
    try {
      await rename(staged, bundle);
    } catch (error) {
      // Never leave the Mac without felis: the old version goes back.
      await rename(old, bundle);
      throw error;
    }
    await rm(old, { recursive: true, force: true });
    this.#staged = undefined;
    if (relaunch) {
      app.relaunch();
      app.exit(0);
    }
  }

  #changed(): UpdateState {
    const state = this.state();
    this.#onChange(state);
    return state;
  }
}
