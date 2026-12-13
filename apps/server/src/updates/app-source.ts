import { type AppUpdateReply, appUpdateReplySchema } from "@felis/shared";
import { AppError } from "../errors.ts";
import type { UpdateSource } from "./source.ts";

/** Electron's port to the app that runs this process. */
export type ParentPort = {
  on(event: "message", listener: (event: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
};

/** Undefined unless the Mac app runs this server. */
export function parentPort(): ParentPort | undefined {
  return "parentPort" in process
    ? ((process.parentPort as ParentPort | null) ?? undefined)
    : undefined;
}

/** The Mac app downloads and replaces both itself and this server. */
export function appSource(port: ParentPort): UpdateSource {
  const waiting = new Map<number, (reply: AppUpdateReply) => void>();
  let last = 0;
  port.on("message", ({ data }) => {
    const reply = appUpdateReplySchema.safeParse(data);
    if (!reply.success) return;
    waiting.get(reply.data.id)?.(reply.data);
    waiting.delete(reply.data.id);
  });
  async function ask(what: "fetch" | "install"): Promise<AppUpdateReply> {
    const id = ++last;
    const { promise, resolve } = Promise.withResolvers<AppUpdateReply>();
    waiting.set(id, resolve);
    port.postMessage({ id, ask: what });
    const reply = await promise;
    if (!reply.ok) {
      throw new AppError("UPDATE_UNREACHABLE", "updates:errors.unreachable");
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
