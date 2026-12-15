import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import type { Logger } from "pino";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import { nodeEnv } from "../node-env.ts";
import { writeModelCatalog } from "./catalog.ts";
import { writeCodexConfig } from "./config.ts";
import {
  createRpcConnection,
  type RpcConnection,
  type RpcHandlers,
} from "./rpc.ts";

const initializeResultSchema = z.object({
  userAgent: z.string(),
  codexHome: z.string(),
  platformOs: z.string(),
});

export type InitializeResult = z.infer<typeof initializeResultSchema>;

const packageJsonSchema = z.object({ version: z.string().optional() });

export type AppServer = {
  rpc: RpcConnection;
  initialize: InitializeResult;
  /** Resolves when the process has exited. */
  exited: Promise<void>;
  /** Process id, useful to check that the process group is gone. */
  pid: number;
  /** SIGTERM to the whole process group, SIGKILL after 3 s; resolves once exited. */
  stop(): Promise<void>;
};

/** Starts one `codex app-server`, performs the handshake and owns its lifecycle. */
export async function startAppServer(options: {
  codexHome: string;
  handlers: RpcHandlers;
  logger: Logger;
  /** Another app-server to run, for tests; Codex itself by default. */
  command?: string[] | undefined;
  /** Extra command line settings for Codex, for tests. */
  args?: string[] | undefined;
  /** How long a JSON-RPC request may wait for an answer, for tests. */
  requestTimeoutMs?: number | undefined;
}): Promise<AppServer> {
  await writeCodexConfig(options.codexHome);
  const version = readClientVersion();
  const codexBin = createRequire(import.meta.url).resolve(
    "@openai/codex/bin/codex.js",
  );
  const env = {
    PATH: process.env.PATH ?? "",
    LANG: "C.UTF-8",
    HOME: options.codexHome,
    CODEX_HOME: options.codexHome,
    ...nodeEnv(),
  };
  if (!options.command) {
    const catalog = await writeModelCatalog({
      codexBin,
      codexHome: options.codexHome,
      env,
    });
    await writeCodexConfig(options.codexHome, catalog);
  }
  const [file = process.execPath, ...args] = options.command ?? [
    process.execPath,
    codexBin,
    "app-server",
    ...(options.args ?? []),
  ];
  const child = spawn(file, args, {
    detached: true,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const pid = child.pid;
  if (pid === undefined || !child.stdin || !child.stdout || !child.stderr) {
    throw new AppError("CODEX_START_FAILED", "providers:errors.codexNoStdio");
  }
  logStderr(child.stderr, options.logger);
  let stopServer: (() => Promise<void>) | undefined;
  const rpc = createRpcConnection(
    child.stdout,
    child.stdin,
    options.handlers,
    options.logger,
    {
      ...(options.requestTimeoutMs !== undefined && {
        defaultTimeoutMs: options.requestTimeoutMs,
      }),
      onStuck: stuck(options.logger, pid, () => stopServer),
    },
  );
  const exited = watchExit(child, rpc, options.logger);
  const stop = createStop(child, pid, exited, options.logger);
  stopServer = stop;
  try {
    const initialize = await rpc.request(
      "initialize",
      initializeParams(version),
      initializeResultSchema,
    );
    rpc.notify("initialized", {});
    return { rpc, initialize, exited, pid, stop };
  } catch (cause) {
    rpc.close();
    await stop();
    throw cause;
  }
}

function stuck(
  logger: Logger,
  pid: number,
  stop: () => (() => Promise<void>) | undefined,
): () => void {
  return () => {
    logger.warn({ pid }, "codex app-server unresponsive: stopping it");
    void stop()?.().catch((error: unknown) => {
      logger.warn(
        { err: error, pid },
        "failed to stop an unresponsive codex app-server",
      );
    });
  };
}

/** felis's version, as Codex sees it in clientInfo; 0.0.0 while unreleased. */
function readClientVersion(): string {
  const file = createRequire(import.meta.url)("../../../package.json");
  return packageJsonSchema.parse(file).version ?? "0.0.0";
}

function initializeParams(version: string): unknown {
  return {
    clientInfo: { name: "felis", title: "felis", version },
    capabilities: { experimentalApi: true, requestAttestation: false },
  };
}

function logStderr(stderr: Readable, logger: Logger): void {
  const lines = createInterface({ input: stderr });
  lines.on("line", (line) => logger.debug({ line }, "codex stderr"));
}

function watchExit(
  child: ChildProcess,
  rpc: RpcConnection,
  logger: Logger,
): Promise<void> {
  return new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      if (code !== null && code !== 0) {
        logger.warn({ code, signal }, "codex app-server exited with an error");
      }
      rpc.close();
      resolve();
    });
    child.once("error", (cause) => {
      logger.warn({ err: cause }, "codex app-server failed to start");
      rpc.close();
      resolve();
    });
  });
}

function createStop(
  child: ChildProcess,
  pid: number,
  exited: Promise<void>,
  logger: Logger,
): () => Promise<void> {
  let stopping: Promise<void> | undefined;
  return () => {
    stopping ??= stopProcess(child, pid, exited, logger);
    return stopping;
  };
}

async function stopProcess(
  child: ChildProcess,
  pid: number,
  exited: Promise<void>,
  logger: Logger,
): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    await exited;
    return;
  }
  killGroup(pid, "SIGTERM", logger);
  const force = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      killGroup(pid, "SIGKILL", logger);
    }
  }, 3000);
  try {
    await exited;
  } finally {
    clearTimeout(force);
  }
}

function killGroup(pid: number, signal: NodeJS.Signals, logger: Logger): void {
  try {
    process.kill(-pid, signal);
  } catch (cause) {
    if (isNoSuchProcess(cause)) {
      logger.debug({ pid, signal }, "codex process group already gone");
      return;
    }
    logger.warn(
      { err: cause, pid, signal },
      "failed to stop the codex process group",
    );
  }
}

function isNoSuchProcess(cause: unknown): boolean {
  return cause instanceof Error && "code" in cause && cause.code === "ESRCH";
}
