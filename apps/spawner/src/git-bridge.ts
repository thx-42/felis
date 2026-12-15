import { createInterface } from "node:readline";
import { PassThrough, type Readable, type Writable } from "node:stream";
import {
  type GitCredentialAsk,
  type SpawnerRequest,
  spawnerMessageSchema,
} from "@felis/shared";
import type Docker from "dockerode";
import { z } from "zod";
import type { Log } from "./connection.ts";
import { DriverError } from "./docker-runtime.ts";
import { PROJECT_LABEL, projectContainerName } from "./project-names.ts";

type Answer = Extract<SpawnerRequest, { type: "project.git.answer" }>;
export type GitCredential = Answer["credential"];

/** The relay running in a project's container: its stdin and stdout. */
export type Relay = { input: Writable; output: Readable; close(): void };
export type OpenRelay = (projectId: string) => Promise<Relay>;

/** An ask of the relay, before the spawner adds the project. */
const relayAskSchema = spawnerMessageSchema.options[3]
  .omit({ type: true, projectId: true })
  .strict();

type Options = {
  open: OpenRelay;
  log: Log;
  restartDelayMs?: number;
  maxRestarts?: number;
  answerTimeoutMs?: number;
  /** How long a relay must live for its restarts to count from zero again. */
  steadyMs?: number;
};

type Entry = {
  projectId: string;
  relay: Relay | undefined;
  stopped: boolean;
  restarts: number;
  pending: Map<string, NodeJS.Timeout>;
  restartTimer: NodeJS.Timeout | undefined;
};

/** The relay a running project has, as a `docker exec` of `git-bridge.mjs`. */
export function dockerRelay(docker: Docker): OpenRelay {
  return async (projectId) => {
    const container = docker.getContainer(projectContainerName(projectId));
    const exec = await container.exec({
      Cmd: ["node", "/usr/local/lib/felis/git-bridge.mjs"],
      User: "dev",
      WorkingDir: "/workspace",
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: false,
    });
    const stream = await exec.start({ hijack: true, stdin: true });
    const output = new PassThrough();
    const errors = new PassThrough();
    errors.resume();
    docker.modem.demuxStream(stream, output, errors);
    const end = () => output.end();
    stream.once("end", end);
    stream.once("close", end);
    stream.once("error", end);
    return { input: stream, output, close: () => stream.destroy() };
  };
}

/** The ids of the projects whose container runs, to give them a relay. */
export async function runningProjects(docker: Docker): Promise<string[]> {
  const containers = await docker.listContainers({
    filters: { label: [PROJECT_LABEL], status: ["running"] },
  });
  return containers.flatMap((info) => {
    const id = info.Labels[PROJECT_LABEL];
    return id === undefined ? [] : [id];
  });
}

const lineSchema = z.string().transform((line, context) => {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    context.addIssue({ code: "custom", message: "not JSON" });
    return z.NEVER;
  }
});

type Sink = (ask: GitCredentialAsk) => boolean;

type State = {
  open: OpenRelay;
  log: Log;
  restartDelayMs: number;
  maxRestarts: number;
  answerTimeoutMs: number;
  steadyMs: number;
  entries: Map<string, Entry>;
  sink: Sink | undefined;
};

function write(entry: Entry, askId: string, credential: GitCredential) {
  const timer = entry.pending.get(askId);
  if (timer !== undefined) clearTimeout(timer);
  entry.pending.delete(askId);
  entry.relay?.input.write(`${JSON.stringify({ askId, credential })}\n`);
}

function onLine(state: State, entry: Entry, line: string) {
  const { projectId } = entry;
  const parsed = lineSchema.pipe(relayAskSchema).safeParse(line);
  if (!parsed.success) {
    state.log(`Invalid line from the Git relay of "${projectId}", ignored.`);
    return;
  }
  const ask = parsed.data;
  const refuse = () => write(entry, ask.askId, null);
  const timer = setTimeout(refuse, state.answerTimeoutMs);
  timer.unref();
  entry.pending.set(ask.askId, timer);
  const sent =
    state.sink?.({ type: "git.credential.ask", projectId, ...ask }) ?? false;
  if (!sent) {
    state.log(
      `No server to ask for a Git credential of "${projectId}": refused.`,
    );
    refuse();
  }
}

function closed(state: State, entry: Entry, startedAt: number) {
  entry.relay = undefined;
  for (const timer of entry.pending.values()) clearTimeout(timer);
  entry.pending.clear();
  if (entry.stopped) return;
  if (Date.now() - startedAt >= state.steadyMs) entry.restarts = 0;
  if (entry.restarts >= state.maxRestarts) {
    state.log(
      `The Git relay of "${entry.projectId}" keeps stopping: given up.`,
    );
    state.entries.delete(entry.projectId);
    return;
  }
  entry.restarts += 1;
  entry.restartTimer = setTimeout(() => {
    entry.restartTimer = undefined;
    void launch(state, entry);
  }, state.restartDelayMs);
  entry.restartTimer.unref();
}

function stopEntry(entries: Map<string, Entry>, projectId: string): void {
  const entry = entries.get(projectId);
  if (entry === undefined) return;
  entries.delete(projectId);
  entry.stopped = true;
  if (entry.restartTimer !== undefined) {
    clearTimeout(entry.restartTimer);
    entry.restartTimer = undefined;
  }
  for (const timer of entry.pending.values()) clearTimeout(timer);
  entry.pending.clear();
  entry.relay?.close();
}

async function launch(state: State, entry: Entry): Promise<void> {
  if (entry.stopped) return;
  const { projectId } = entry;
  const startedAt = Date.now();
  let relay: Relay;
  try {
    relay = await state.open(projectId);
  } catch (error) {
    state.log(`The Git relay of "${projectId}" did not start.`, error);
    closed(state, entry, startedAt);
    return;
  }
  if (entry.stopped) {
    relay.close();
    return;
  }
  entry.relay = relay;
  relay.input.on("error", (error) =>
    state.log(`The Git relay of "${projectId}" refused an answer.`, error),
  );
  const lines = createInterface({ input: relay.output, crlfDelay: Infinity });
  lines.on("line", (line) => onLine(state, entry, line));
  lines.once("close", () => closed(state, entry, startedAt));
}

/**
 * One relay per running project: its asks go to the server as
 * `git.credential.ask`, the server's answers go back to it. A credential is
 * passed on, never logged nor kept.
 */
export function createGitBridges(options: Options) {
  const state: State = {
    open: options.open,
    log: options.log,
    restartDelayMs: options.restartDelayMs ?? 2000,
    maxRestarts: options.maxRestarts ?? 5,
    answerTimeoutMs: options.answerTimeoutMs ?? 120_000,
    steadyMs: options.steadyMs ?? 30_000,
    entries: new Map(),
    sink: undefined,
  };
  const { entries } = state;
  return {
    /** Where the asks go: the open connection to the server, or nothing. */
    attach(sink: Sink | undefined) {
      state.sink = sink;
    },
    start(projectId: string) {
      if (entries.has(projectId)) return;
      const entry: Entry = {
        projectId,
        relay: undefined,
        stopped: false,
        restarts: 0,
        pending: new Map(),
        restartTimer: undefined,
      };
      entries.set(projectId, entry);
      void launch(state, entry);
    },
    stop(projectId: string) {
      stopEntry(entries, projectId);
    },
    stopAll() {
      for (const projectId of [...entries.keys()])
        stopEntry(entries, projectId);
    },
    answer(projectId: string, askId: string, credential: GitCredential) {
      const entry = entries.get(projectId);
      if (entry?.relay === undefined) {
        throw new DriverError(
          "NOT_FOUND",
          `Project "${projectId}" has no Git relay: start the project, then retry the Git command.`,
        );
      }
      write(entry, askId, credential);
    },
  };
}

export type GitBridges = ReturnType<typeof createGitBridges>;
