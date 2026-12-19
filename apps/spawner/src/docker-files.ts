import type { SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import type { Container } from "dockerode";
import {
  DriverError,
  MAX_OUTPUT_BYTES,
  runCommand,
  stderrText,
} from "./docker-runtime.ts";
import { trackCommand } from "./running-commands.ts";

/** Where a file operation runs: the container, its user and the folder paths start at. */
export type FilesContext = {
  docker: Docker;
  container: Container;
  user: string;
  cwd: string;
  /** Set for a computer's seat: its home, display and temporary files. */
  env?: string[];
};

const MARK = "FELIS_EXEC";

/**
 * Docker cannot kill an exec, so the command carries a mark in its environment,
 * inherited by all it starts: cancelling kills every process that has it.
 */
function trackExec(context: FilesContext, id: string | undefined) {
  if (id === undefined) return undefined;
  // The id travels as an argument, never inside the script.
  const script = `for p in /proc/[0-9]*; do grep -qzxF -- "$1" "$p/environ" 2>/dev/null && kill -KILL "\${p#/proc/}"; done; true`;
  return trackCommand(id, () => {
    runCommand(context.docker, {
      container: context.container,
      cmd: ["sh", "-c", script, "sh", `${MARK}=${id}`],
      user: context.user,
      cwd: context.cwd,
      stdoutLimit: MAX_OUTPUT_BYTES,
    }).catch((error: unknown) => {
      process.stderr.write(`Command not cancelled: ${String(error)}\n`);
    });
  });
}

/** Runs a command as the context's user; the container is already known to exist. */
export async function execIn(
  context: FilesContext,
  input: {
    id?: string | undefined;
    command: string;
    cwd?: string | undefined;
    timeoutMs: number;
  },
): Promise<SpawnerResult<"exec">> {
  const forget = trackExec(context, input.id);
  const seconds = String(Math.ceil(input.timeoutMs / 1000));
  const outcome = await runCommand(context.docker, {
    container: context.container,
    cmd: ["timeout", "--kill-after=2", seconds, "bash", "-lc", input.command],
    user: context.user,
    cwd: input.cwd ?? context.cwd,
    stdoutLimit: MAX_OUTPUT_BYTES,
    env: [
      ...(context.env ?? []),
      ...(input.id === undefined ? [] : [`${MARK}=${input.id}`]),
    ],
  }).finally(() => forget?.());
  return {
    exitCode: outcome.exitCode,
    stdout: outcome.stdout.bytes.toString("utf8"),
    stderr: outcome.stderr.bytes.toString("utf8"),
    truncated: outcome.stdout.truncated || outcome.stderr.truncated,
    timedOut: outcome.exitCode === 124 || outcome.exitCode === 137,
    durationMs: outcome.durationMs,
  };
}

/** Reads at most `maxBytes` of a file; a missing or unreadable file is an error. */
export async function readFileIn(
  context: FilesContext,
  input: { path: string; maxBytes: number; encoding?: "base64" | undefined },
): Promise<SpawnerResult<"file.read">> {
  const outcome = await runCommand(context.docker, {
    container: context.container,
    cmd: ["head", "-c", String(input.maxBytes + 1), "--", input.path],
    user: context.user,
    cwd: context.cwd,
    stdoutLimit: input.maxBytes + 1,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "NOT_FOUND",
      `Cannot read "${input.path}": ${stderrText(outcome)}`,
    );
  }
  const truncated =
    outcome.stdout.bytes.length > input.maxBytes || outcome.stdout.truncated;
  return {
    content: outcome.stdout.bytes
      .subarray(0, input.maxBytes)
      .toString(input.encoding ?? "utf8"),
    truncated,
  };
}

/** Writes stdin to `$1`, creating its parent; `--` keeps dash-leading paths safe. */
export const writeFileScript = 'mkdir -p -- "$(dirname -- "$1")" && cat > "$1"';

/** Writes a file, creating its parent folders; the content comes on stdin. */
export async function writeFileIn(
  context: FilesContext,
  input: { path: string; content: string },
): Promise<SpawnerResult<"file.write">> {
  const outcome = await runCommand(context.docker, {
    container: context.container,
    cmd: ["sh", "-c", writeFileScript, "sh", input.path],
    user: context.user,
    cwd: context.cwd,
    stdoutLimit: MAX_OUTPUT_BYTES,
    stdin: input.content,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "DOCKER_FAILED",
      `Cannot write "${input.path}": ${stderrText(outcome)}. Check the folder permissions in the environment.`,
    );
  }
  return { bytes: Buffer.byteLength(input.content, "utf8") };
}
