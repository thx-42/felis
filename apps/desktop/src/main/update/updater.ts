import { execFile } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import {
  type Channel,
  channelOf,
  channelSchema,
  type UpdateState,
  versionSchema,
} from "@felis/shared";
import { app } from "electron";
import { z } from "zod";
import { installRuntime, saveRuntimeImages } from "../local-runtime.ts";
import type { LocalServer } from "../local-server.ts";
import { logger } from "../log.ts";
import { updateKey } from "./key.ts";
import { latestUpdate, type Update } from "./release.ts";
import { replaceApp } from "./replacement.ts";
import { signedByUs } from "./verify.ts";

const run = promisify(execFile);
const firstCheckMs = 30_000;
const everyMs = 6 * 60 * 60_000;
const downloadWithinMs = 30 * 60_000;
const maxDownloadBytes = 2_000_000_000;
const settingsSchema = z.object({
  auto: z.boolean().default(true),
  channel: channelSchema.optional(),
});

async function download(url: string, path: string): Promise<void> {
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

/** The choices a settings file holds: the app's own, or its instance's. */
async function settingsIn(file: string) {
  if (!existsSync(file)) return settingsSchema.parse({});
  return settingsSchema.parse(JSON.parse(await readFile(file, "utf8")));
}

type Next = Update & { state: "downloading" | "ready" | "failed" };
type Deps = {
  /** This Mac's own instance, replaced with the app (D-237). */
  local: LocalServer;
  /** Whether it is the one shown. */
  withInstance(): boolean;
  /** Whether the window is open: it opens again as it was. */
  isVisible(): boolean;
  onChange(state: UpdateState): void;
};

/** Updates from our GitHub releases, checked before anything is installed (D-199). */
export class Updater {
  readonly #dir: string;
  readonly #key = updateKey();
  readonly #deps: Deps;
  #auto = true;
  #channel: Channel | undefined;
  #next: Next | undefined;
  #staged: string | undefined;
  #checking: Promise<void> | undefined;

  constructor(dir: string, deps: Deps) {
    this.#dir = dir;
    this.#deps = deps;
  }

  get dir(): string {
    return this.#dir;
  }

  state(): UpdateState {
    const next = this.#next;
    return {
      current: app.getVersion(),
      arch: process.arch,
      updatable: this.#key !== undefined && app.isPackaged,
      withInstance: this.#deps.withInstance(),
      auto: this.#auto,
      channel: this.#channel ?? channelOf(app.getVersion()),
      next:
        next === undefined
          ? null
          : {
              version: next.version,
              highlights: next.highlights,
              state: next.state,
            },
    };
  }

  async start(): Promise<void> {
    const own = await settingsIn(join(this.#dir, "settings.json"));
    this.#auto = own.auto;
    this.#channel = own.channel;
    if (!this.state().updatable) return;
    await this.#removeOldDownloads();
    const check = () =>
      void this.check().catch((error: unknown) =>
        logger.warn({ err: error }, "update check failed"),
      );
    setTimeout(check, firstCheckMs).unref();
    setInterval(check, everyMs).unref();
  }

  async setAuto(auto: boolean): Promise<UpdateState> {
    this.#auto = auto;
    await this.#save();
    return this.#changed();
  }

  /** What was ready belongs to the other channel: it is dropped and looked for. */
  async setChannel(channel: Channel): Promise<UpdateState> {
    this.#channel = channel;
    this.#next = undefined;
    this.#staged = undefined;
    await this.#save();
    const running = this.#checking ?? Promise.resolve();
    void running
      .catch(() => undefined) // Its own caller reports it.
      .then(() => (this.state().updatable ? this.check() : undefined))
      .catch((error: unknown) =>
        logger.warn({ err: error }, "update check failed"),
      );
    return this.#changed();
  }

  async #save(): Promise<void> {
    await mkdir(this.#dir, { recursive: true });
    await writeFile(
      join(this.#dir, "settings.json"),
      JSON.stringify({ auto: this.#auto, channel: this.#channel }),
    );
  }

  /** The channel followed: on this Mac's own instance, the one set there. */
  async #followed(): Promise<Channel> {
    const chosen = this.#deps.withInstance()
      ? (await settingsIn(this.#instanceSettings())).channel
      : this.#channel;
    return chosen ?? channelOf(app.getVersion());
  }

  #instanceSettings(): string {
    return join(this.#deps.local.files.data, "updates.json");
  }

  /** On this Mac's own instance, its administrator chose in its settings. */
  async installsAlone(): Promise<boolean> {
    if (this.#next?.state !== "ready") return false;
    return this.#deps.withInstance()
      ? (await settingsIn(this.#instanceSettings())).auto
      : this.#auto;
  }

  /** Looks for a version and downloads it; asked twice, it does it once. */
  check(): Promise<void> {
    this.#checking ??= this.#check().finally(() => {
      this.#checking = undefined;
    });
    return this.#checking;
  }

  async #check(): Promise<void> {
    const key = this.#key;
    if (key === undefined) return;
    const channel = await this.#followed();
    const update = await latestUpdate(app.getVersion(), process.arch, key, {
      channel,
    });
    const known = this.#next;
    if (update === undefined) return;
    if (known?.version === update.version && known.state === "ready") return;
    const next: Next = { ...update, state: "downloading" };
    this.#next = next;
    this.#changed();
    try {
      const staged = await this.#fetchAndCheck(update, key);
      await this.#fetchServer(update, key);
      // Another channel may have been chosen meanwhile: this one is dropped.
      if (this.#next !== next) return;
      this.#staged = staged;
      next.state = "ready";
    } catch (error) {
      // Tried again at the next check.
      next.state = "failed";
      throw error;
    } finally {
      this.#changed();
    }
  }

  /** Downloads, checks the signature, unpacks aside: nothing is replaced yet. */
  async #fetchAndCheck(update: Update, key: string): Promise<string> {
    const folder = join(this.#dir, update.version);
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    const archive = join(folder, "felis.zip");
    await download(update.appUrl, archive);
    await download(`${update.appUrl}.sig`, `${archive}.sig`);
    const signature = await readFile(`${archive}.sig`, "utf8");
    if (!(await signedByUs(archive, signature, key))) {
      throw new Error("the archive is not signed by felis's key");
    }
    await run("ditto", ["-x", "-k", archive, join(folder, "app")]);
    await rm(archive, { force: true });
    return join(folder, "app", "felis.app");
  }

  /** The server of this Mac's instance, so that the restart waits for nothing. */
  async #fetchServer(update: Update, key: string): Promise<void> {
    const { settings, runtimes } = this.#deps.local.files;
    if (!existsSync(settings)) return;
    const source = {
      archiveUrl: update.serverUrl,
      signatureUrl: `${update.serverUrl}.sig`,
      publicKey: key,
    };
    const root = await installRuntime(
      runtimes,
      update.version,
      source,
      () => undefined,
    );
    await saveRuntimeImages(root, update.images);
  }

  /** Puts the checked version in place as the app quits, then opens it or not. */
  async install(relaunch: boolean): Promise<void> {
    const next = this.#staged;
    const version = this.#next?.version;
    if (next === undefined || version === undefined) return;
    if (this.#next?.state !== "ready") return;
    const bundle = resolve(app.getPath("exe"), "..", "..", "..");
    if (!bundle.endsWith(".app")) return;
    // Its data is copied once nothing writes there any more.
    await this.#deps.local.stopped();
    await replaceApp(this.#dir, {
      version,
      from: app.getVersion(),
      app: bundle,
      next,
      data: this.#deps.local.files.data,
      reopen: !relaunch ? "no" : this.#deps.isVisible() ? "yes" : "hidden",
    });
    this.#staged = undefined;
  }

  async #removeOldDownloads(): Promise<void> {
    if (!existsSync(this.#dir)) return;
    for (const entry of await readdir(this.#dir)) {
      if (versionSchema.safeParse(entry).success) {
        await rm(join(this.#dir, entry), { recursive: true, force: true });
      }
    }
  }

  #changed(): UpdateState {
    const state = this.state();
    this.#deps.onChange(state);
    return state;
  }
}
