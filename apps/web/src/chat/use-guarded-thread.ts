import { useThread } from "./use-thread.ts";

/** The thread, whose messages wait for what must hold before they leave. */
export function useGuardedThread(
  workspaceId: string,
  threadId: string,
  beforeSend: (() => Promise<void>) | undefined,
): ReturnType<typeof useThread> {
  const thread = useThread(workspaceId, threadId);
  if (beforeSend === undefined) return thread;
  return {
    ...thread,
    post: async (...message) => {
      await beforeSend();
      await thread.post(...message);
    },
  };
}
