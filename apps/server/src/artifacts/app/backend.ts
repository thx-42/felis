import { type ChildProcess, fork } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { artifact } from "../../db/artifact-schema.ts";
import type { Database } from "../../db/database.ts";
import { AppError } from "../../errors.ts";
import {
  type BackendAnswer,
  type BackendTask,
  backendAnswerSchema,
  backendLimits,
} from "./backend-protocol.ts";

type Outcome = Omit<BackendAnswer, "id">;
type Waiting = {
  task: BackendTask;
  deadline: number;
  minRunMs: number;
  done: (outcome: Outcome) => void;
  refuse: () => void;
  expiry?: NodeJS.Timeout;
};

export type BackendTimeouts = {
  codeMs?: number;
  killMs?: number;
  waitMs?: number;
};

let child: ChildProcess | undefined;
let lastId = 0;
/** One call at a time; the others wait their turn. */
let running: Waiting | undefined;
let waiting: Waiting[] = [];
let timer: NodeJS.Timeout | undefined;
/** An idle process gives its memory back. */
const idleMs = 60_000;

const busy = () => new AppError("ARTIFACT_BUSY", "artifacts:errors.busy");

function finish(outcome: Outcome): void {
  clearTimeout(timer);
  const done = running?.done;
  running = undefined;
  done?.(outcome);
  next();
}

/** Ends the process, and with it whatever it was doing. */
function drop(): void {
  const gone = child;
  child = undefined;
  gone?.removeAllListeners();
  // Killed while its start is still reported: the call already has its answer.
  gone?.on("error", () => undefined);
  gone?.kill("SIGKILL");
}

function stop(reason: string): void {
  drop();
  finish({ error: reason });
}

const backendDir = dirname(fileURLToPath(import.meta.url));

function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    // A missing path is not granted; the runtime will say so.
    return path;
  }
}

/** The project's installed modules, which hold the sandbox runtime. */
function dependencyRoots(): string[] {
  const roots: string[] = [];
  let dir = backendDir;
  for (;;) {
    const modules = join(dir, "node_modules");
    if (existsSync(modules)) roots.push(modules);
    const parent = dirname(dir);
    if (parent === dir) return roots;
    dir = parent;
  }
}

/**
 * The exact file-system grants of the sandbox: its own script and runtime,
 * and the one app's data directory, writable. Never the whole machine.
 */
export function backendExecArgv(file: string | null): string[] {
  const reads = new Set<string>();
  const writes = new Set<string>();
  for (const path of [backendDir, realPath(backendDir)]) reads.add(path);
  for (const root of dependencyRoots()) {
    reads.add(root);
    reads.add(realPath(root));
  }
  if (file !== null) {
    const folder = dirname(file);
    for (const path of [folder, realPath(folder)]) {
      reads.add(path);
      writes.add(path);
    }
  }
  return [
    "--permission",
    ...[...reads].map((path) => `--allow-fs-read=${path}`),
    ...[...writes].map((path) => `--allow-fs-write=${path}`),
    "--disable-warning=ExperimentalWarning",
  ];
}

/** The data folder the current process may write, when it has one. */
let grantedFolder: string | null = null;

function started(task: BackendTask): ChildProcess {
  const folder = task.file === null ? null : dirname(task.file);
  // Another app's folder needs another grant: the idle process starts over.
  if (child && folder !== null && grantedFolder !== folder) drop();
  if (child) return child;
  const fresh = fork(new URL("./backend-process.ts", import.meta.url), {
    // Nothing of the server's environment is in reach, even of felis's code,
    // and the process can neither open a connection nor start another one.
    env: {},
    execArgv: backendExecArgv(task.file),
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  fresh.unref();
  fresh.channel?.unref();
  fresh.on("message", (message: unknown) => {
    const { id, ...outcome } = backendAnswerSchema.parse(message);
    if (id === running?.task.id) finish(outcome);
  });
  fresh.on("error", (error) => stop(error.message));
  fresh.on("exit", (code) => {
    child = undefined;
    if (running) finish({ error: `server.ts stopped (${code})` });
  });
  child = fresh;
  grantedFolder = folder;
  return fresh;
}

/** The app served last: another one goes first. */
let lastFile: string | null | undefined;

/** The oldest call of another app than the last served, so none holds all. */
function takeNext(): Waiting | undefined {
  const other = waiting.findIndex((entry) => entry.task.file !== lastFile);
  return waiting.splice(Math.max(other, 0), 1)[0];
}

function next(): void {
  const first = takeNext();
  if (!first) {
    timer = setTimeout(drop, idleMs);
    timer.unref();
    return;
  }
  clearTimeout(first.expiry);
  const left = first.deadline - Date.now();
  if (left < first.minRunMs) {
    first.refuse();
    next();
    return;
  }
  running = first;
  lastFile = first.task.file;
  // A query that never ends blocks the whole process: it goes with it.
  timer = setTimeout(() => stop("server.ts did not answer in time"), left);
  started(first.task).send(first.task);
}

/** A call that waited too long leaves the queue, never to run. */
function expire(entry: Waiting): void {
  waiting = waiting.filter((other) => other !== entry);
  entry.refuse();
}

function full(file: string | null): boolean {
  const same = waiting.filter((entry) => entry.task.file === file).length;
  return (
    waiting.length >= backendLimits.queuedCalls ||
    same >= backendLimits.queuedCallsPerApp
  );
}

/**
 * Runs an app's server for one call (D-235), in a process of its own and in a
 * sandbox without network, files nor felis: only its own database. Rejects
 * with `ARTIFACT_BUSY` when it cannot run it in time: nothing was written.
 */
export function runBackend(
  task: Omit<BackendTask, "id">,
  timeouts: BackendTimeouts = {},
): Promise<Outcome> {
  const killMs = timeouts.killMs ?? backendLimits.killMs;
  const waitMs = timeouts.waitMs ?? backendLimits.waitMs;
  const codeMs = timeouts.codeMs ?? task.codeMs;
  return new Promise((done, reject) => {
    if (full(task.file)) return reject(busy());
    lastId += 1;
    const entry: Waiting = {
      task: {
        ...task,
        ...(codeMs === undefined ? {} : { codeMs }),
        id: lastId,
      },
      deadline: Date.now() + killMs,
      minRunMs: killMs - waitMs,
      done,
      refuse: () => reject(busy()),
    };
    waiting.push(entry);
    if (running) {
      entry.expiry = setTimeout(expire, waitMs, entry);
      return;
    }
    clearTimeout(timer);
    next();
  });
}

const folderOf = (dataDir: string) => join(dataDir, "artifact-data");
const appFolderOf = (dataDir: string, artifactId: string) =>
  join(folderOf(dataDir), artifactId);

async function moveLegacyFile(from: string, to: string): Promise<void> {
  if (!existsSync(from) || existsSync(to)) return;
  await rename(from, to);
}

/** Where an app keeps its tables, isolated in its own directory. */
export async function appDatabaseFile(
  dataDir: string,
  artifactId: string,
): Promise<string> {
  const dir = appFolderOf(dataDir, artifactId);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "app.db");
  const legacy = join(folderOf(dataDir), `${artifactId}.db`);
  await moveLegacyFile(legacy, file);
  await moveLegacyFile(`${legacy}-journal`, `${file}-journal`);
  await moveLegacyFile(`${legacy}-wal`, `${file}-wal`);
  await moveLegacyFile(`${legacy}-shm`, `${file}-shm`);
  return file;
}

export async function dropAppData(
  dataDir: string,
  artifactId: string,
): Promise<void> {
  await rm(appFolderOf(dataDir, artifactId), { recursive: true, force: true });
  const legacy = join(folderOf(dataDir), `${artifactId}.db`);
  await rm(legacy, { force: true });
  await rm(`${legacy}-journal`, { force: true });
  await rm(`${legacy}-wal`, { force: true });
  await rm(`${legacy}-shm`, { force: true });
}

/** Data whose app went with its workspace: cleared when the server starts. */
export async function sweepAppData(
  db: Database,
  dataDir: string,
): Promise<void> {
  await mkdir(folderOf(dataDir), { recursive: true, mode: 0o700 });
  const alive = new Set(
    db
      .select({ id: artifact.id })
      .from(artifact)
      .all()
      .map((row) => row.id),
  );
  const files = await readdir(folderOf(dataDir));
  const ids = new Set(files.map((name) => name.split(".")[0] ?? ""));
  for (const id of ids) {
    if (id !== "" && !alive.has(id)) await dropAppData(dataDir, id);
  }
}
