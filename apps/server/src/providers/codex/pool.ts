import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { SubscriptionQuotas } from "@felis/shared";
import type { Logger } from "pino";
import { z } from "zod";
import { AppError } from "../../errors.ts";
import { subscriptionDir } from "../subscriptions.ts";
import { createLoginTracker, type LoginState } from "./logins.ts";
import { type AppServer, startAppServer } from "./process.ts";
import { quotasOf } from "./quotas.ts";
import type { RpcConnection, RpcHandlers } from "./rpc.ts";

/** Receives what Codex says about one of its threads. */
export type ThreadListener = RpcHandlers;

export type CodexLink = {
  rpc: RpcConnection;
  /** The empty folder Codex works in: its own tools are off (D-041). */
  workDir: string;
  /** Resolves when the app-server process is gone. */
  closed: Promise<void>;
  listen(codexThreadId: string, listener: ThreadListener): () => void;
  release(): void;
};

export type { LoginState };

type Listeners = Map<string, ThreadListener>;

type Entry = {
  server: Promise<AppServer>;
  listeners: Listeners;
  users: number;
  idle?: NodeJS.Timeout | undefined;
};

type PoolOptions = {
  dataDir: string;
  logger: Logger;
  idleMs?: number;
  command?: string[];
  requestTimeoutMs?: number;
};

type PoolState = {
  options: PoolOptions;
  entries: Map<string, Entry>;
  stopping: Map<string, Promise<void>>;
  quotas: Map<string, SubscriptionQuotas>;
  idleMs: number;
  logins: ReturnType<typeof createLoginTracker>;
};

const aboutThread = z.object({ threadId: z.string() });
const rateLimits = z.object({ rateLimits: z.unknown() });
const loginCompleted = z.object({
  loginId: z.string().nullable(),
  success: z.boolean(),
  error: z.string().nullable(),
});

/** Sends each message of Codex to the turn of the thread it is about. */
function router(
  listeners: Listeners,
  onQuotas: (quotas: SubscriptionQuotas) => void,
  onLogin: (loginId: string, success: boolean, error: string | null) => void,
): RpcHandlers {
  const listenerOf = (params: unknown) => {
    const about = aboutThread.safeParse(params);
    return about.success ? listeners.get(about.data.threadId) : undefined;
  };
  return {
    async onRequest(method, params) {
      const listener = listenerOf(params);
      if (!listener) {
        throw new AppError("CODEX_NO_TURN", "providers:errors.noTurnAwaiting", {
          params: { method },
        });
      }
      return listener.onRequest(method, params);
    },
    onNotification(method, params) {
      if (method === "account/login/completed") {
        const parsed = loginCompleted.safeParse(params);
        if (parsed.success && parsed.data.loginId !== null) {
          onLogin(parsed.data.loginId, parsed.data.success, parsed.data.error);
        }
        return;
      }
      if (method === "account/rateLimits/updated") {
        const parsed = rateLimits.safeParse(params);
        const read = parsed.success ? quotasOf(parsed.data.rateLimits) : null;
        if (read) onQuotas(read);
      }
      listenerOf(params)?.onNotification(method, params);
    },
  };
}

function linkTo(
  entry: Entry,
  server: AppServer,
  workDir: string,
  release: () => void,
): CodexLink {
  let released = false;
  return {
    rpc: server.rpc,
    workDir,
    closed: server.exited,
    listen(codexThreadId, listener) {
      entry.listeners.set(codexThreadId, listener);
      return () => entry.listeners.delete(codexThreadId);
    },
    release() {
      if (released) return;
      released = true;
      release();
    },
  };
}

const home = (options: PoolOptions, providerId: string) =>
  subscriptionDir(options.dataDir, providerId);

function openEntry(state: PoolState, providerId: string): Entry {
  const { options, entries, quotas } = state;
  const listeners: Listeners = new Map();
  const server = startAppServer({
    codexHome: join(home(options, providerId), "codex"),
    handlers: router(
      listeners,
      (read) => quotas.set(providerId, read),
      (loginId, success, error) =>
        state.logins.completed(providerId, loginId, success, error),
    ),
    logger: options.logger.child({ codex: providerId }),
    ...(options.command && { command: options.command }),
    ...(options.requestTimeoutMs !== undefined && {
      requestTimeoutMs: options.requestTimeoutMs,
    }),
  });
  const entry: Entry = { server, listeners, users: 0 };
  // A dead process is forgotten, with the login it followed: the next turn
  // starts a new one.
  const forget = (rpc?: RpcConnection) => {
    if (entries.get(providerId) === entry) entries.delete(providerId);
    if (rpc) state.logins.ended(providerId, rpc);
  };
  server.then(
    (started) => started.exited.then(() => forget(started.rpc)),
    () => forget(),
  );
  entries.set(providerId, entry);
  return entry;
}

function stopEntry(
  state: PoolState,
  providerId: string,
  entry: Entry,
): Promise<void> {
  clearTimeout(entry.idle);
  if (state.entries.get(providerId) === entry) state.entries.delete(providerId);
  const stoppingEntry = (state.stopping.get(providerId) ?? Promise.resolve())
    .then(() => entry.server)
    .then((started) => started.stop())
    .catch((error: unknown) => {
      state.options.logger.warn(
        { err: error, provider: providerId },
        "Stopping the codex app-server failed",
      );
    })
    .finally(() => {
      if (state.stopping.get(providerId) === stoppingEntry) {
        state.stopping.delete(providerId);
      }
    });
  state.stopping.set(providerId, stoppingEntry);
  return stoppingEntry;
}

async function stopProvider(
  state: PoolState,
  providerId: string,
): Promise<void> {
  const entry = state.entries.get(providerId);
  if (entry) await stopEntry(state, providerId, entry);
  const pending = state.stopping.get(providerId);
  if (pending) await pending;
}

function releaseEntry(
  state: PoolState,
  providerId: string,
  entry: Entry,
): void {
  entry.users -= 1;
  if (entry.users > 0) return;
  entry.idle = setTimeout(() => {
    if (state.entries.get(providerId) === entry) {
      void stopEntry(state, providerId, entry);
    }
  }, state.idleMs);
}

async function acquireEntry(
  state: PoolState,
  providerId: string,
  signal?: AbortSignal,
): Promise<CodexLink> {
  signal?.throwIfAborted();
  const ending = state.stopping.get(providerId);
  if (ending) await waitWithSignal(ending, signal);
  signal?.throwIfAborted();
  const entry = state.entries.get(providerId) ?? openEntry(state, providerId);
  clearTimeout(entry.idle);
  entry.users += 1;
  try {
    const server = await waitWithSignal(entry.server, signal);
    signal?.throwIfAborted();
    const workDir = join(home(state.options, providerId), "work");
    await waitWithSignal(
      mkdir(workDir, { recursive: true, mode: 0o700 }),
      signal,
    );
    return linkTo(entry, server, workDir, () =>
      releaseEntry(state, providerId, entry),
    );
  } catch (error) {
    releaseEntry(state, providerId, entry);
    throw error;
  }
}

async function stopAllEntries(state: PoolState): Promise<void> {
  const current = [...state.entries.entries()];
  await Promise.all(current.map(([id, entry]) => stopEntry(state, id, entry)));
  await Promise.all([...state.stopping.values()]);
}

/** One `codex app-server` per ChatGPT subscription, stopped when idle (D-037). */
export function createCodexPool(options: PoolOptions) {
  const state: PoolState = {
    options,
    entries: new Map(),
    stopping: new Map(),
    quotas: new Map(),
    idleMs: options.idleMs ?? 5 * 60_000,
    get logins() {
      return logins;
    },
  };
  const logins = createLoginTracker((providerId) =>
    acquireEntry(state, providerId),
  );

  return {
    acquire: (providerId: string, signal?: AbortSignal) =>
      acquireEntry(state, providerId, signal),
    login: logins.login,
    loginState: logins.stateOf,
    stop: (providerId: string) => stopProvider(state, providerId),
    stopAll: () => stopAllEntries(state),
    quotas: (providerId: string) => state.quotas.get(providerId) ?? null,
    running: (providerId: string) => state.entries.has(providerId),
  };
}

export type CodexPool = ReturnType<typeof createCodexPool>;

function waitWithSignal<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}
