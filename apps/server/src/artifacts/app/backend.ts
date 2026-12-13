import { type ChildProcess, fork } from "node:child_process";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { artifact } from "../../db/artifact-schema.ts";
import type { Database } from "../../db/database.ts";
import {
  type BackendAnswer,
  type BackendTask,
  backendAnswerSchema,
  backendLimits,
} from "./backend-protocol.ts";

type Outcome = Omit<BackendAnswer, "id">;
type Waiting = { task: BackendTask; done: (outcome: Outcome) => void };

let child: ChildProcess | undefined;
let lastId = 0;
/** One at a time: the first is running, the others wait their turn. */
const queue: Waiting[] = [];
let timer: NodeJS.Timeout | undefined;
/** An idle process gives its memory back. */
const idleMs = 60_000;

function finish(outcome: Outcome): void {
  clearTimeout(timer);
  queue.shift()?.done(outcome);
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

function started(): ChildProcess {
  if (child) return child;
  const fresh = fork(new URL("./backend-process.ts", import.meta.url), {
    // Nothing of the server's environment is in reach, even of felis's code,
    // and the process can neither open a connection nor start another one.
    env: {},
    execArgv: [
      "--permission",
      "--allow-fs-read=*",
      "--allow-fs-write=*",
      "--disable-warning=ExperimentalWarning",
    ],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  fresh.unref();
  fresh.channel?.unref();
  fresh.on("message", (message: unknown) => {
    const { id, ...outcome } = backendAnswerSchema.parse(message);
    if (id === queue[0]?.task.id) finish(outcome);
  });
  fresh.on("error", (error) => stop(error.message));
  fresh.on("exit", (code) => {
    child = undefined;
    if (queue.length > 0) finish({ error: `server.ts stopped (${code})` });
  });
  child = fresh;
  return fresh;
}

function next(): void {
  const first = queue[0];
  if (!first) {
    timer = setTimeout(drop, idleMs);
    timer.unref();
    return;
  }
  // A query that never ends blocks the whole process: it goes with it.
  timer = setTimeout(
    () => stop("server.ts did not answer in time"),
    backendLimits.killMs,
  );
  started().send(first.task);
}

/**
 * Runs an app's server for one call (D-235), in a process of its own and in a
 * sandbox without network, files nor felis: only its own database.
 */
export function runBackend(task: Omit<BackendTask, "id">): Promise<Outcome> {
  return new Promise((done) => {
    lastId += 1;
    queue.push({ task: { ...task, id: lastId }, done });
    if (queue.length > 1) return;
    clearTimeout(timer);
    next();
  });
}

const folderOf = (dataDir: string) => join(dataDir, "artifact-data");

/** Where an app keeps its tables, whatever its version. */
export async function appDatabaseFile(
  dataDir: string,
  artifactId: string,
): Promise<string> {
  await mkdir(folderOf(dataDir), { recursive: true, mode: 0o700 });
  return join(folderOf(dataDir), `${artifactId}.db`);
}

export async function dropAppData(
  dataDir: string,
  artifactId: string,
): Promise<void> {
  const file = join(folderOf(dataDir), `${artifactId}.db`);
  await rm(file, { force: true });
  await rm(`${file}-journal`, { force: true });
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
