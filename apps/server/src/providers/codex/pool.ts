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

/** One `codex app-server` per ChatGPT subscription, stopped when idle (D-037). */
export function createCodexPool(options: PoolOptions) {
  const entries = new Map<string, Entry>();
  const quotas = new Map<string, SubscriptionQuotas>();
  const idleMs = options.idleMs ?? 5 * 60_000;
  const home = (providerId: string) =>
    subscriptionDir(options.dataDir, providerId);
  const logins = createLoginTracker(acquire);

  function open(providerId: string): Entry {
    const listeners: Listeners = new Map();
    const server = startAppServer({
      codexHome: join(home(providerId), "codex"),
      handlers: router(
        listeners,
        (read) => quotas.set(providerId, read),
        (loginId, success, error) =>
          logins.completed(providerId, loginId, success, error),
      ),
      logger: options.logger.child({ codex: providerId }),
      command: options.command,
    });
    const entry: Entry = { server, listeners, users: 0 };
    // A dead process is forgotten, with the login it followed: the next turn
    // starts a new one.
    const forget = (rpc?: RpcConnection) => {
      if (entries.get(providerId) === entry) entries.delete(providerId);
      if (rpc) logins.ended(providerId, rpc);
    };
    server.then(
      (started) => started.exited.then(() => forget(started.rpc)),
      () => forget(),
    );
    entries.set(providerId, entry);
    return entry;
  }

  function release(providerId: string, entry: Entry): void {
    entry.users -= 1;
    if (entry.users > 0) return;
    entry.idle = setTimeout(() => {
      if (entries.get(providerId) === entry) entries.delete(providerId);
      void entry.server.then((server) => server.stop());
    }, idleMs);
  }

  async function acquire(providerId: string): Promise<CodexLink> {
    const entry = entries.get(providerId) ?? open(providerId);
    clearTimeout(entry.idle);
    entry.users += 1;
    try {
      const server = await entry.server;
      const workDir = join(home(providerId), "work");
      await mkdir(workDir, { recursive: true, mode: 0o700 });
      return linkTo(entry, server, workDir, () => release(providerId, entry));
    } catch (error) {
      entry.users -= 1;
      throw error;
    }
  }

  const stopAll = () => stopEntries(entries);

  return {
    acquire,
    login: logins.login,
    loginState: logins.stateOf,
    stopAll,
    quotas: (providerId: string) => quotas.get(providerId) ?? null,
    running: (providerId: string) => entries.has(providerId),
  };
}

async function stopEntries(entries: Map<string, Entry>): Promise<void> {
  const all = [...entries.values()];
  entries.clear();
  for (const entry of all) clearTimeout(entry.idle);
  const servers = await Promise.allSettled(all.map((entry) => entry.server));
  await Promise.all(
    servers.map((started) =>
      started.status === "fulfilled" ? started.value.stop() : undefined,
    ),
  );
}

export type CodexPool = ReturnType<typeof createCodexPool>;
