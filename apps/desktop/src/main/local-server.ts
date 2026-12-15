import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import {
  type AppUpdateAsk,
  type AppUpdateReply,
  appUpdateAskSchema,
} from "@felis/shared";
import { app, type UtilityProcess, utilityProcess } from "electron";
import { z } from "zod";
import { probeInstance } from "./device-login.ts";
import {
  installRuntime,
  removeOtherRuntimes,
  serverEntry,
} from "./local-runtime.ts";
import { logger } from "./log.ts";
import { spawnerUrl } from "./mac-link.ts";
import { updateKey } from "./update/key.ts";

/** Where each release keeps its files, the server for this Mac among them. */
const releaseDownloads = "https://github.com/thx-42/felis/releases/download";

const settingsSchema = z.object({ port: z.number().int().min(1024) });
const firstDelayMs = 2_000;
const longestDelayMs = 60_000;
const readyWithinMs = 90_000;
/**
 * What the agents' computers run: the image published with this very version,
 * so a nightly gets the nightly's computers. From the sources, the last release.
 */
function computerImage(): string {
  const tag = app.isPackaged ? app.getVersion() : "latest";
  return `ghcr.io/thx-42/felis-computer:${tag}`;
}

/** Where the instance of this Mac keeps everything (D-201). */
export function localFiles(dir: string) {
  return {
    dir,
    data: join(dir, "data"),
    settings: join(dir, "local.json"),
    runtimes: join(dir, "runtime"),
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    log: join(dir, "server.log"),
  };
}

export type Progress = (done: number, total: number) => void;

/**
 * The server's code and pages: fetched from this version's release the first
 * time (D-202), straight from the repository in development.
 */
async function serverRoot(dir: string, onBytes: Progress): Promise<string> {
  if (!app.isPackaged) return join(import.meta.dirname, "..", "..", "..");
  const publicKey = updateKey();
  if (publicKey === undefined) {
    throw new Error(
      "this build has no release key: it cannot fetch the server",
    );
  }
  const version = app.getVersion();
  const archiveUrl = `${releaseDownloads}/v${version}/felis-server-mac-${process.arch}.tar.gz`;
  return installRuntime(
    dir,
    version,
    { archiveUrl, signatureUrl: `${archiveUrl}.sig`, publicKey },
    onBytes,
  );
}

function serverPaths(root: string) {
  return {
    entry: serverEntry(root),
    web: join(root, "apps", "web", "dist"),
    nodeBundle: join(import.meta.dirname, "felis-node.mjs"),
  };
}

/** A free port on this Mac, chosen once and then kept: the address does not change. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === "object" && address !== null
          ? resolve(address.port)
          : reject(new Error("no port was given")),
      );
    });
  });
}

async function portOf(settings: string): Promise<number> {
  const stored = await readFile(settings, "utf8").then(
    (text) => settingsSchema.safeParse(JSON.parse(text)),
    () => undefined,
  );
  if (stored?.success) return stored.data.port;
  const port = await freePort();
  await writeFile(settings, JSON.stringify({ port }));
  return port;
}

/**
 * felis itself, run by the app for whoever uses it without a server (D-201):
 * on 127.0.0.1 only, while the app runs, restarted after a crash.
 */
export class LocalServer {
  readonly #files: ReturnType<typeof localFiles>;
  #child: UtilityProcess | undefined;
  /** The spawner of this instance's own machine: the agents' computers, in Docker. */
  #computers: UtilityProcess | undefined;
  #computersTimer: NodeJS.Timeout | undefined;
  #computersDelayMs = firstDelayMs;
  #timer: NodeJS.Timeout | undefined;
  #delayMs = firstDelayMs;
  #origin: string | undefined;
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

  /** Starts it if needed (fetching it the first time), and resolves once it answers. */
  async start(onBytes: Progress = () => undefined): Promise<string> {
    await mkdir(this.#files.data, { recursive: true });
    const origin = await this.origin();
    const first = !this.#wanted;
    if (first) {
      const root = await serverRoot(this.#files.runtimes, onBytes);
      this.#wanted = true;
      this.#delayMs = firstDelayMs;
      this.#spawn(origin, root);
      this.#computersDelayMs = firstDelayMs;
      this.#spawnComputers(origin, root);
    }
    await this.#ready(origin);
    if (first && app.isPackaged) {
      await removeOtherRuntimes(this.#files.runtimes, app.getVersion());
    }
    return origin;
  }

  stop(): void {
    this.#wanted = false;
    clearTimeout(this.#timer);
    clearTimeout(this.#computersTimer);
    this.#child?.kill();
    this.#child = undefined;
    this.#computers?.kill();
    this.#computers = undefined;
  }

  /** Stops it, and resolves once nothing writes in its data any more. */
  async stopped(): Promise<void> {
    const children = [this.#child, this.#computers].filter(
      (child) => child?.pid !== undefined,
    );
    const ends = children.map(
      (child) => new Promise((done) => child?.once("exit", done)),
    );
    this.stop();
    await Promise.all(ends);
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
    for (;;) {
      try {
        await probeInstance(origin);
        return;
      } catch (error) {
        if (Date.now() > until) throw error;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }

  #spawn(origin: string, root: string): void {
    if (!this.#wanted) return;
    const paths = serverPaths(root);
    const port = new URL(origin).port;
    const child = utilityProcess.fork(paths.entry, [], {
      serviceName: "felis-server",
      stdio: "pipe",
      env: {
        ...process.env,
        NODE_ENV: "production",
        FELIS_LISTEN: `127.0.0.1:${port}`,
        FELIS_ORIGIN: origin,
        FELIS_DATA_DIR: this.#files.data,
        FELIS_WEB_DIR: paths.web,
        FELIS_NODE_BUNDLE: paths.nodeBundle,
        FELIS_SETUP_TOKEN_FILE: this.#files.setupToken,
        FELIS_VERSION: app.getVersion(),
        FELIS_UPDATED_BY: this.onUpdateAsk ? "app" : "docker",
        // Machines and their pairing: this Mac links itself through them (D-202).
        FELIS_SPAWNER_TOKEN_FILE: join(this.#files.data, "spawner.token"),
      },
    });
    this.#child = child;
    child.on("message", (message) => void this.#answer(child, message));
    // The server's own journal, kept beside its data; both pipes are read.
    const log = createWriteStream(this.#files.log, { flags: "a" });
    child.stdout?.pipe(log);
    child.stderr?.pipe(log);
    child.on("exit", (code) => {
      log.end();
      if (this.#child !== child) return;
      this.#child = undefined;
      logger.warn({ code }, "the local felis server stopped");
      this.#timer = setTimeout(() => this.#spawn(origin, root), this.#delayMs);
      this.#delayMs = Math.min(this.#delayMs * 2, longestDelayMs);
    });
  }

  /**
   * The local machine's own spawner, in Docker mode: without it the agents of
   * this Mac's instance get no computer ("spawner not connected"). It uses the
   * token the server wrote for that machine, and restarts after a crash.
   */
  #spawnComputers(origin: string, root: string): void {
    if (!this.#wanted) return;
    const child = utilityProcess.fork(serverPaths(root).nodeBundle, [], {
      serviceName: "felis-computers",
      stdio: "pipe",
      env: {
        ...process.env,
        FELIS_SPAWNER_URL: spawnerUrl(origin),
        FELIS_SPAWNER_TOKEN_FILE: join(this.#files.data, "spawner.token"),
        FELIS_NO_HOST: "1",
        FELIS_COMPUTER_IMAGE: computerImage(),
        // The image's own network: the compose one does not exist on a Mac.
        FELIS_COMPUTER_NETWORK: "bridge",
      },
    });
    this.#computers = child;
    // Both pipes are read: a full pipe would stall it.
    for (const pipe of [child.stdout, child.stderr]) {
      pipe?.on("data", (chunk: Buffer) =>
        logger.info({ node: chunk.toString().trim() }, "felis-computers"),
      );
    }
    child.on("exit", (code) => {
      if (this.#computers !== child) return;
      this.#computers = undefined;
      logger.warn({ code }, "the spawner of the computers stopped");
      this.#computersTimer = setTimeout(
        () => this.#spawnComputers(origin, root),
        this.#computersDelayMs,
      );
      this.#computersDelayMs = Math.min(
        this.#computersDelayMs * 2,
        longestDelayMs,
      );
    });
  }
}
