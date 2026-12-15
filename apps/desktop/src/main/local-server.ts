import { createWriteStream } from "node:fs";
import {
  type AppUpdateAsk,
  type AppUpdateReply,
  appUpdateAskSchema,
} from "@felis/shared";
import { app, type UtilityProcess, utilityProcess } from "electron";
import { probeInstance } from "./device-login.ts";
import {
  freePort,
  type LocalFiles,
  localFiles,
  portFree,
  portOf,
  prepareLocalFiles,
  writePort,
} from "./local-files.ts";
import { computerImage, removeOtherRuntimes } from "./local-runtime.ts";
import {
  computersEnv,
  serverEnv,
  serverPaths,
  serverRoot,
} from "./local-server-root.ts";
import { logger } from "./log.ts";

export { localFiles };

const firstDelayMs = 2_000;
const longestDelayMs = 60_000;
const readyWithinMs = 90_000;
const stopWithinMs = 5_000;
/** Local development only: no signed manifest names the computer image. */
const devComputerImage = "ghcr.io/thx-42/felis-computer:latest";

export type Progress = (done: number, total: number) => void;

/**
 * felis itself, run by the app for whoever uses it without a server (D-201):
 * on 127.0.0.1 only, while the app runs, restarted after a crash.
 */
export class LocalServer {
  readonly #files: LocalFiles;
  #child: UtilityProcess | undefined;
  /** The spawner of this instance's own machine: the agents' computers, in Docker. */
  #computers: UtilityProcess | undefined;
  #computersTimer: NodeJS.Timeout | undefined;
  #computersDelayMs = firstDelayMs;
  #timer: NodeJS.Timeout | undefined;
  #delayMs = firstDelayMs;
  #origin: string | undefined;
  #root: string | undefined;
  #images: { felis: string; computer: string } | undefined;
  #starting: Promise<string> | undefined;
  #generation = 0;
  #wanted = false;
  /** What the server asks about its next version: the app replaces both (D-237). */
  onUpdateAsk:
    | ((ask: AppUpdateAsk["ask"]) => Promise<AppUpdateReply["next"]>)
    | undefined;

  constructor(dir: string) {
    this.#files = localFiles(dir);
  }

  get files() {
    return this.#files;
  }

  /** The origin of this Mac's instance, once it has been chosen. */
  async origin(): Promise<string> {
    this.#origin ??= `http://localhost:${await portOf(this.#files.settings)}`;
    return this.#origin;
  }

  /** Starts it if needed, and resolves once it answers. */
  start(onBytes: Progress = () => undefined): Promise<string> {
    this.#starting ??= this.#start(onBytes).finally(() => {
      this.#starting = undefined;
    });
    return this.#starting;
  }

  #ensureLive(generation: number): void {
    if (generation !== this.#generation) {
      throw new Error("the local felis server was stopped");
    }
  }

  async #start(onBytes: Progress): Promise<string> {
    const gen = this.#generation;
    await prepareLocalFiles(this.#files);
    this.#ensureLive(gen);
    let origin = await this.origin();
    this.#ensureLive(gen);
    const first = !this.#wanted;
    if (first) {
      origin = await this.#reserveOrigin(origin);
      this.#ensureLive(gen);
      const { root, images } = await serverRoot(this.#files.runtimes, onBytes);
      this.#ensureLive(gen);
      this.#root = root;
      this.#images = images;
      this.#wanted = true;
      this.#delayMs = firstDelayMs;
      this.#spawn(origin);
      this.#computersDelayMs = firstDelayMs;
      this.#spawnComputers(origin);
    }
    await this.#ready(origin);
    this.#ensureLive(gen);
    if (first && app.isPackaged && process.platform === "darwin") {
      await removeOtherRuntimes(this.#files.runtimes, app.getVersion());
    }
    return origin;
  }

  /** Keeps the port if it is free; a busy one (EADDRINUSE) gets a new port. */
  async #reserveOrigin(origin: string): Promise<string> {
    if (await portFree(Number(new URL(origin).port))) return origin;
    const next = await freePort();
    await writePort(this.#files.settings, next);
    this.#origin = `http://localhost:${next}`;
    logger.warn(
      { port: next },
      "the local felis port was busy: chosen another",
    );
    return this.#origin;
  }

  stop(): void {
    this.#generation += 1;
    this.#wanted = false;
    clearTimeout(this.#timer);
    clearTimeout(this.#computersTimer);
    this.#child?.kill();
    this.#child = undefined;
    this.#computers?.kill();
    this.#computers = undefined;
  }

  /** Stops it, and resolves once nothing writes in its data any more. */
  async stopped(timeoutMs = stopWithinMs): Promise<void> {
    const inflight = this.#starting?.catch(() => undefined);
    const exits = [this.#child, this.#computers]
      .filter((child): child is UtilityProcess => child?.pid !== undefined)
      .map(
        (child) =>
          new Promise<void>((done) => void child.once("exit", () => done())),
      );
    const ended = Promise.all([...(inflight ? [inflight] : []), ...exits]);
    this.stop();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      ended,
      new Promise<void>((done) => {
        timer = setTimeout(done, timeoutMs);
      }),
    ]);
    clearTimeout(timer);
  }

  async #answer(child: UtilityProcess, message: unknown): Promise<void> {
    const asked = appUpdateAskSchema.safeParse(message);
    if (!asked.success || this.onUpdateAsk === undefined) return;
    const { id, ask } = asked.data;
    let reply: AppUpdateReply = { id, ok: false };
    try {
      reply = { id, ok: true, next: await this.onUpdateAsk(ask) };
    } catch (error) {
      logger.warn({ err: error }, "the update asked for failed");
    }
    child.postMessage(reply);
  }

  async #ready(origin: string): Promise<void> {
    const until = Date.now() + readyWithinMs;
    let last: unknown;
    for (;;) {
      if (!this.#child)
        throw new Error("the local felis server stopped before it answered");
      try {
        await probeInstance(origin);
        if (this.#child) return;
      } catch (error) {
        last = error;
      }
      if (!this.#child)
        throw new Error("the local felis server stopped before it answered");
      if (Date.now() > until) {
        throw last instanceof Error
          ? last
          : new Error("the local felis server did not answer");
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  #spawn(origin: string): void {
    if (!this.#wanted || this.#root === undefined) return;
    const env = serverEnv(
      this.#files,
      this.#root,
      origin,
      this.onUpdateAsk ? "app" : "docker",
    );
    const child = utilityProcess.fork(serverPaths(this.#root).entry, [], {
      serviceName: "felis-server",
      stdio: "pipe",
      env,
    });
    this.#child = child;
    child.on("message", (message) => void this.#answer(child, message));
    const log = createWriteStream(this.#files.log, { flags: "a", mode: 0o600 });
    child.stdout?.pipe(log);
    child.stderr?.pipe(log);
    child.on("exit", (code) => {
      log.end();
      if (this.#child !== child) return;
      this.#child = undefined;
      logger.warn({ code }, "the local felis server stopped");
      this.#scheduleSpawn();
    });
  }

  #scheduleSpawn(): void {
    if (!this.#wanted) return;
    const delay = this.#delayMs;
    this.#delayMs = Math.min(delay * 2, longestDelayMs);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      void this.#respawn().catch((error: unknown) => {
        logger.warn({ err: error }, "the local felis server could not restart");
        this.#scheduleSpawn();
      });
    }, delay);
  }

  async #respawn(): Promise<void> {
    if (!this.#wanted || this.#root === undefined) return;
    const previous = await this.origin();
    const origin = await this.#reserveOrigin(previous);
    if (origin !== previous) this.#restartComputers(origin);
    this.#spawn(origin);
  }

  /** The local machine's own Docker spawner, restarted after a crash. */
  #spawnComputers(origin: string): void {
    if (!this.#wanted || this.#root === undefined) return;
    // A standalone AppImage build may have no release image digests.
    if (app.isPackaged && process.platform === "linux" && !this.#images) return;
    const image = computerImage(
      this.#images,
      app.isPackaged ? undefined : devComputerImage,
    );
    const child = utilityProcess.fork(serverPaths(this.#root).nodeBundle, [], {
      serviceName: "felis-computers",
      stdio: "pipe",
      env: computersEnv(this.#files, origin, image),
    });
    this.#computers = child;
    for (const pipe of [child.stdout, child.stderr]) {
      pipe?.on("data", (chunk: Buffer) =>
        logger.info({ node: chunk.toString().trim() }, "felis-computers"),
      );
    }
    child.on("exit", (code) => {
      if (this.#computers !== child) return;
      this.#computers = undefined;
      logger.warn({ code }, "the spawner of the computers stopped");
      this.#scheduleComputers(origin);
    });
  }

  #scheduleComputers(origin: string): void {
    if (!this.#wanted) return;
    const delay = this.#computersDelayMs;
    this.#computersDelayMs = Math.min(delay * 2, longestDelayMs);
    clearTimeout(this.#computersTimer);
    this.#computersTimer = setTimeout(() => {
      try {
        this.#spawnComputers(origin);
      } catch (error) {
        logger.warn(
          { err: error },
          "the spawner of the computers could not start",
        );
        this.#scheduleComputers(origin);
      }
    }, delay);
  }

  #restartComputers(origin: string): void {
    clearTimeout(this.#computersTimer);
    const old = this.#computers;
    this.#computers = undefined;
    old?.kill();
    this.#computersDelayMs = firstDelayMs;
    this.#spawnComputers(origin);
  }
}
