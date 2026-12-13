import type { Logger } from "pino";
import { nameSession } from "../chat/auto-title.ts";
import type { ToollessDeps } from "./toolless.ts";

/** Names sessions beside the runs, which never wait for it. */
export function createNaming(
  deps: ToollessDeps & { logger?: Logger | undefined },
  notify: (workspaceId: string) => void,
) {
  const pending = new Set<Promise<void>>();
  return {
    after(threadId: string): void {
      const naming = nameSession(deps, threadId)
        .then((workspaceId) => {
          if (workspaceId) notify(workspaceId);
        })
        // A session without a name keeps the one it had.
        .catch((error: unknown) => {
          deps.logger?.warn({ err: error, threadId }, "Session not named");
        })
        .finally(() => pending.delete(naming));
      pending.add(naming);
    },
    async idle(): Promise<void> {
      while (pending.size > 0) await Promise.all(pending);
    },
  };
}
