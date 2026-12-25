import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, open, rm, stat, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { DriverError } from "./docker-runtime.ts";
import {
  ensureEditorInstalled,
  type Installing,
} from "./folder-editor-install.ts";
import { killGroup } from "./folder-exec.ts";

const START_TIMEOUT_MS = 60_000;
const KNOWN_PLACES = [
  "/opt/homebrew/bin/code-server",
  "/usr/local/bin/code-server",
];

/** VS Code as people know it, with nothing sent to anyone (D-171). */
const settings = JSON.stringify({
  "workbench.colorTheme": "Default Dark Modern",
  "telemetry.telemetryLevel": "off",
  "update.mode": "none",
  "workbench.startupEditor": "none",
  "security.workspace.trust.enabled": false,
});

/** code-server where the person's shell finds it, else where Homebrew puts it. */
async function findBinary(places: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)(
      process.env.SHELL ?? "/bin/sh",
      ["-lc", "command -v code-server"],
    );
    const found = stdout.trim().split("\n").pop() ?? "";
    if (found !== "") return found;
  } catch {
    // Not on the PATH: the usual places are tried next.
  }
  for (const place of places) {
    if (await stat(place).catch(() => undefined)) return place;
  }
  return undefined;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

/**
 * An editor has no password: it listens on a socket file only this account may
 * open, not on a port any program of the Mac could. The number felis asks it by
 * stands for that file.
 */
const sockets = new Map<number, string>();

/** The socket behind an editor's number; undefined for a real port. */
export function editorSocket(port: number): string | undefined {
  return sockets.get(port);
}

function answers(port: number): Promise<boolean> {
  const socketPath = sockets.get(port);
  if (socketPath === undefined) return Promise.resolve(false);
  return new Promise((resolve) => {
    const request = get(
      { socketPath, path: "/healthz", timeout: 1000 },
      (reply) => {
        reply.resume();
        resolve(reply.statusCode === 200);
      },
    );
    request.once("timeout", () => request.destroy());
    request.once("error", () => resolve(false));
  });
}

async function waitUntilUp(port: number, child: ChildProcess): Promise<void> {
  const until = Date.now() + START_TIMEOUT_MS;
  let failed = false;
  child.once("error", () => {
    failed = true;
  });
  while (Date.now() < until) {
    if (failed || child.exitCode !== null) break;
    if (await answers(port)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  killGroup(child, "SIGTERM");
  throw new DriverError(
    "DOCKER_FAILED",
    "The editor did not start in time: see editor/felis.log in the app folder, then try again.",
  );
}

/** Writes the settings once, then starts code-server detached on that socket. */
async function launch(
  binary: string,
  base: string,
  folder: string,
  socketPath: string,
): Promise<ChildProcess> {
  const dir = join(base, "editor");
  await mkdir(join(dir, "User"), { recursive: true });
  const settingsFile = join(dir, "User", "settings.json");
  if (!(await stat(settingsFile).catch(() => undefined))) {
    await writeFile(settingsFile, settings, "utf8");
  }
  const log = await open(join(dir, "felis.log"), "a");
  const child = spawn(
    binary,
    [
      "--socket",
      socketPath,
      "--socket-mode",
      "600",
      "--auth",
      "none",
      "--disable-telemetry",
      "--disable-update-check",
      "--disable-workspace-trust",
      "--user-data-dir",
      dir,
      folder,
    ],
    { detached: true, stdio: ["ignore", log.fd, log.fd] },
  );
  await log.close();
  return child;
}

type StartInput = {
  projectId: string;
  folder: string;
  children: Set<ChildProcess>;
};
type StartResult = { port: number; root: string } | { installing: Installing };

/**
 * One code-server per project, each on its own socket, opened on the
 * project's folder (D-171, D-174). It lives in the project's process set, so
 * stopping the project stops it too.
 */
export function createFolderEditors(
  base: string,
  places: string[] = KNOWN_PLACES,
  ensure: typeof ensureEditorInstalled = ensureEditorInstalled,
) {
  const ports = new Map<string, number>();
  const starting = new Map<string, Promise<StartResult>>();

  async function startOnce(input: StartInput): Promise<StartResult> {
    const known = ports.get(input.projectId);
    if (known !== undefined && (await answers(known))) {
      return { port: known, root: input.folder };
    }
    let binary = await findBinary(places);
    if (binary === undefined) {
      const managed = await ensure(base);
      if ("installing" in managed) return managed;
      binary = managed.binary;
    }
    const port = await freePort();
    // Private to this account, and short: a socket's path is limited.
    const place = await mkdtemp(join(tmpdir(), "felis-ide-"));
    const socketPath = join(place, "s");
    const child = await launch(binary, base, input.folder, socketPath);
    sockets.set(port, socketPath);
    input.children.add(child);
    child.once("exit", () => {
      sockets.delete(port);
      // A folder left in the temporary ones: the system empties them.
      rm(place, { recursive: true, force: true }).catch(() => undefined);
      input.children.delete(child);
      if (ports.get(input.projectId) === port) ports.delete(input.projectId);
    });
    await waitUntilUp(port, child);
    ports.set(input.projectId, port);
    return { port, root: input.folder };
  }

  return {
    /** Concurrent calls for one project share the same start. */
    start(input: StartInput): Promise<StartResult> {
      const running = starting.get(input.projectId);
      if (running) return running;
      const attempt = startOnce(input).finally(() => {
        starting.delete(input.projectId);
      });
      starting.set(input.projectId, attempt);
      return attempt;
    },
  };
}
