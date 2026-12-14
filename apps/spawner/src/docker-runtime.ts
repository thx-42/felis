import { type Duplex, Writable } from "node:stream";
import type { ComputerState } from "@felis/shared";
import type Docker from "dockerode";
import type { Container, ContainerInspectInfo } from "dockerode";

export type DriverErrorCode =
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "DOCKER_FAILED"
  | "TIMEOUT"
  | "REFUSED";

export class DriverError extends Error {
  readonly code: DriverErrorCode;

  constructor(code: DriverErrorCode, message: string) {
    super(message);
    this.name = "DriverError";
    this.code = code;
  }
}

export const MAX_OUTPUT_BYTES = 64 * 1024;

export type Output = { bytes: Buffer; truncated: boolean };

type RunInput = {
  container: Container;
  cmd: string[];
  user: string;
  cwd: string;
  stdoutLimit: number;
  stdin?: string;
  env?: string[];
};

export type RunOutcome = {
  exitCode: number;
  stdout: Output;
  stderr: Output;
  durationMs: number;
};

export function statusCodeOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const code = error.statusCode;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

function dockerMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    if (typeof error.message === "string") return error.message;
  }
  return String(error);
}

export function failed(action: string, error: unknown): DriverError {
  return new DriverError(
    "DOCKER_FAILED",
    `Docker could not finish ${action}: ${dockerMessage(error)}. Check that the Docker daemon runs and its socket is reachable.`,
  );
}

export function notFound(computerId: string): DriverError {
  return new DriverError(
    "NOT_FOUND",
    `Computer "${computerId}" does not exist: start it before this action.`,
  );
}

export function stateFromStatus(status: string): ComputerState {
  switch (status) {
    case "running":
      return "running";
    case "created":
    case "exited":
    case "paused":
      return "stopped";
    default:
      return "error";
  }
}

export function stateFromInspect(info: ContainerInspectInfo): ComputerState {
  if (info.State.Running) return "running";
  return stateFromStatus(info.State.Status);
}

/** Creates a named volume; an existing one with that name is fine. */
export async function ensureVolume(
  docker: Docker,
  name: string,
  labels: Record<string, string>,
): Promise<void> {
  try {
    await docker.createVolume({ Name: name, Labels: labels });
  } catch (error) {
    if (statusCodeOf(error) !== 409) {
      throw failed("creating the volume", error);
    }
  }
}

export async function removeVolume(
  docker: Docker,
  name: string,
): Promise<void> {
  try {
    await docker.getVolume(name).remove({ force: true });
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("la suppression du volume", error);
    }
  }
}

function capture(limit: number): { sink: Writable; output(): Output } {
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  const sink = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      const buffer = Buffer.from(chunk);
      const room = limit - size;
      if (room <= 0) {
        if (buffer.length > 0) truncated = true;
        callback();
        return;
      }
      const kept = buffer.subarray(0, room);
      chunks.push(kept);
      size += kept.length;
      if (kept.length < buffer.length) truncated = true;
      callback();
    },
  });
  return {
    sink,
    output: () => ({ bytes: Buffer.concat(chunks), truncated }),
  };
}

function waitForStream(
  docker: Docker,
  stream: Duplex,
  stdout: Writable,
  stderr: Writable,
): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once("end", () => resolve());
    stream.once("close", () => resolve());
    stream.once("error", reject);
    docker.modem.demuxStream(stream, stdout, stderr);
  });
}

export async function runCommand(
  docker: Docker,
  input: RunInput,
): Promise<RunOutcome> {
  const startedAt = performance.now();
  const exec = await input.container.exec({
    Cmd: input.cmd,
    User: input.user,
    WorkingDir: input.cwd,
    ...(input.env && { Env: input.env }),
    AttachStdout: true,
    AttachStderr: true,
    ...(input.stdin === undefined ? {} : { AttachStdin: true }),
  });
  const stdout = capture(input.stdoutLimit);
  const stderr = capture(MAX_OUTPUT_BYTES);
  const stream = await exec.start({
    hijack: true,
    stdin: input.stdin !== undefined,
  });
  const finished = waitForStream(docker, stream, stdout.sink, stderr.sink);
  if (input.stdin !== undefined) stream.end(Buffer.from(input.stdin, "utf8"));
  await finished;
  const info = await exec.inspect();
  return {
    exitCode: info.ExitCode ?? -1,
    stdout: stdout.output(),
    stderr: stderr.output(),
    durationMs: Math.round(performance.now() - startedAt),
  };
}

export function stderrText(outcome: RunOutcome): string {
  return outcome.stderr.bytes.toString("utf8").trim() || "no detail";
}
