import { type AppUpdateReply, appUpdateReplySchema } from "@felis/shared";
import { AppError } from "../errors.ts";
import type { UpdateSource } from "./source.ts";

/** Electron's port to the app that runs this process. */
export type ParentPort = {
  on(event: "message", listener: (event: { data: unknown }) => void): void;
  on(event: "close", listener: () => void): void;
  postMessage(message: unknown): void;
};

type Waiter = {
  resolve(reply: AppUpdateReply): void;
  reject(error: AppError): void;
  timer: NodeJS.Timeout;
};

const defaultAskTimeoutMs = 60_000;

function unreachable(): AppError {
  return new AppError("UPDATE_UNREACHABLE", "updates:errors.unreachable");
}

/** Undefined unless the Mac app runs this server. */
export function parentPort(): ParentPort | undefined {
  return "parentPort" in process
    ? ((process.parentPort as unknown as ParentPort | null) ?? undefined)
    : undefined;
}

/** The Mac app downloads and replaces both itself and this server. */
export function appSource(
  port: ParentPort,
  options: { timeoutMs?: number } = {},
): UpdateSource {
  const waiting = new Map<number, Waiter>();
  let last = 0;
  const rejectAll = () => {
    const pending = [...waiting.values()];
    waiting.clear();
    for (const waiter of pending) {
      clearTimeout(waiter.timer);
      waiter.reject(unreachable());
    }
  };
  port.on("message", ({ data }) => {
    const reply = appUpdateReplySchema.safeParse(data);
    if (!reply.success) return;
    const waiter = waiting.get(reply.data.id);
    if (waiter === undefined) return;
    waiting.delete(reply.data.id);
    clearTimeout(waiter.timer);
    waiter.resolve(reply.data);
  });
  port.on("close", rejectAll);
  async function ask(what: "fetch" | "install"): Promise<AppUpdateReply> {
    const id = ++last;
    const { promise, resolve, reject } =
      Promise.withResolvers<AppUpdateReply>();
    const timer = setTimeout(
      () => {
        waiting.delete(id);
        reject(unreachable());
      },
      options.timeoutMs ??
        (what === "fetch" ? 31 * 60_000 : defaultAskTimeoutMs),
    );
    timer.unref();
    waiting.set(id, { resolve, reject, timer });
    try {
      port.postMessage({ id, ask: what });
    } catch (error) {
      waiting.delete(id);
      clearTimeout(timer);
      throw error;
    }
    const reply = await promise;
    if (!reply.ok) {
      throw unreachable();
    }
    return reply;
  }
  return {
    updatable: async () => "yes",
    async fetchLater() {
      const { next } = await ask("fetch");
      if (!next) return undefined;
      const install = async () => void (await ask("install"));
      return { ...next, install };
    },
  };
}
