import { type ChildProcess, spawn } from "node:child_process";
import { constants } from "node:os";
import type { SpawnerResult } from "@felis/shared";
import { DriverError, MAX_OUTPUT_BYTES } from "./docker-runtime.ts";
import { hostPath } from "./folder-paths.ts";
import type { FolderRoots } from "./folder-roots.ts";
import { trackCommand } from "./running-commands.ts";

const WORKSPACE = "/workspace";
const KILL_DELAY_MS = 2000;
const GROUP_CHECK_MS = 2000;

/** What a project.exec asks, without the protocol envelope. */
export type ExecInput = {
  /** The request's id: what `exec.cancel` names. */
  id?: string | undefined;
  projectId: string;
  command: string;
  cwd?: string | undefined;
  timeoutMs: number;
};

type Output = { bytes: Buffer; truncated: boolean };

function outputSink(limit: number): {
  push(chunk: Buffer): void;
  output(): Output;
} {
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  return {
    push(chunk) {
      const room = limit - size;
      if (room <= 0) {
        if (chunk.length > 0) truncated = true;
        return;
      }
      const kept = chunk.subarray(0, room);
      chunks.push(kept);
      size += kept.length;
      if (kept.length < chunk.length) truncated = true;
    },
    output: () => ({ bytes: Buffer.concat(chunks), truncated }),
  };
}

/** SIGTERM to the whole group, then SIGKILL to it if it lingers. */
export function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

type Exit = {
  code: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
};

function exitCodeOf(exit: Exit): number {
  if (exit.code !== null) return exit.code;
  if (exit.signal !== null) return 128 + (constants.signals[exit.signal] ?? 0);
  return 1;
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<Exit> {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    let killer: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child, "SIGTERM");
      killer = setTimeout(() => killGroup(child, "SIGKILL"), KILL_DELAY_MS);
      killer.unref();
    }, timeoutMs);
    child.once("error", (error) => {
      clearTimeout(timer);
      if (killer) clearTimeout(killer);
      reject(
        new DriverError(
          "DOCKER_FAILED",
          `Folder mode could not run the command: ${error.message}. Check that bash is installed.`,
        ),
      );
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (killer) clearTimeout(killer);
      resolve({ code, signal, timedOut });
    });
  });
}

/** Whether something the command started is still there, such as a server. */
export function groupAlive(child: ChildProcess): boolean {
  if (child.pid === undefined) return false;
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * A server left in the background belongs to the project: it stays known until
 * it ends, so that stopping the project stops it. Looked at often, since its
 * number may be given to another program once it is gone.
 */
function forgetWhenDone(
  children: Set<ChildProcess>,
  child: ChildProcess,
): void {
  if (!groupAlive(child)) {
    children.delete(child);
    return;
  }
  const timer = setInterval(() => {
    if (children.has(child) && groupAlive(child)) return;
    clearInterval(timer);
    children.delete(child);
  }, GROUP_CHECK_MS);
  timer.unref();
}

/** Runs bash as a process group from the translated cwd, output bounded per stream. */
export async function runCommand(
  input: ExecInput & {
    roots: FolderRoots;
    env: NodeJS.ProcessEnv;
    children: Set<ChildProcess>;
  },
): Promise<SpawnerResult<"project.exec">> {
  const startedAt = performance.now();
  const child = spawn("bash", ["-lc", input.command], {
    cwd: hostPath(input.roots, input.projectId, input.cwd ?? WORKSPACE),
    env: input.env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stdout = outputSink(MAX_OUTPUT_BYTES);
  const stderr = outputSink(MAX_OUTPUT_BYTES);
  child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
  child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk));
  input.children.add(child);
  // The person stopped the turn: no grace, the whole group goes at once.
  const forget =
    input.id === undefined
      ? undefined
      : trackCommand(input.id, () => killGroup(child, "SIGKILL"));
  try {
    const exit = await waitForExit(child, input.timeoutMs);
    const out = stdout.output();
    const err = stderr.output();
    return {
      exitCode: exitCodeOf(exit),
      stdout: out.bytes.toString("utf8"),
      stderr: err.bytes.toString("utf8"),
      truncated: out.truncated || err.truncated,
      timedOut: exit.timedOut,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    forgetWhenDone(input.children, child);
    forget?.();
  }
}
