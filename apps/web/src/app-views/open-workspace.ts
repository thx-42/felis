import { useQueryClient } from "@tanstack/react-query";
import { type RouterHistory, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useRef } from "react";
import { threadQuery } from "../chat/thread-query.ts";
import { firstThread } from "./default-thread.ts";
import { sidebarQuery } from "./queries.ts";

/** Past this, the page opens anyway and says it is loading. */
const patience = 400;

const within = (work: Promise<unknown>) =>
  Promise.race([work, new Promise((resolve) => setTimeout(resolve, patience))]);

/** Whether someone goes elsewhere meanwhile; a redirect, which replaces, is not. */
function watchLeaving(history: RouterHistory) {
  let left = false;
  const stop = history.subscribe(({ action }) => {
    if (action.type !== "REPLACE") left = true;
  });
  return () => {
    stop();
    return left;
  };
}

/**
 * Opens a workspace straight at its conversation. The page one leaves stays
 * until the next is ready, so that nothing half loaded ever shows; asking for
 * the conversation already open does nothing.
 */
export function useOpenWorkspace() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const latest = useRef(0);

  /** Loads what is missing, and says where the workspace opens. */
  const prepare = useCallback(
    async (workspaceId: string): Promise<string | undefined> => {
      const sidebar = sidebarQuery(workspaceId);
      const known = () =>
        firstThread(queryClient.getQueryData(sidebar.queryKey))?.threadId;
      // A failed request is shown, with its retry, by the page it belongs to.
      if (known() === undefined) await queryClient.prefetchQuery(sidebar);
      const threadId = known();
      if (threadId === undefined) return undefined;
      const thread = threadQuery(threadId);
      // Seen before: shown at once, and brought up to date once open.
      if (queryClient.getQueryData(thread.queryKey) === undefined) {
        await queryClient.prefetchQuery(thread);
      }
      return threadId;
    },
    [queryClient],
  );

  const open = useCallback(
    async (workspaceId: string): Promise<void> => {
      latest.current += 1;
      const click = latest.current;
      const hasLeft = watchLeaving(router.history);
      await within(prepare(workspaceId));
      // Another click came meanwhile, here or elsewhere: it wins.
      if (hasLeft() || click !== latest.current) return;
      const threadId = firstThread(
        queryClient.getQueryData(sidebarQuery(workspaceId).queryKey),
      )?.threadId;
      if (threadId === undefined) {
        await router.navigate({
          to: "/w/$workspaceId",
          params: { workspaceId },
        });
        return;
      }
      const params = { workspaceId, threadId };
      const to = "/w/$workspaceId/t/$threadId";
      const { pathname } = router.buildLocation({ to, params });
      if (pathname === router.latestLocation.pathname) return;
      await router.navigate({ to, params });
    },
    [prepare, queryClient, router],
  );

  return useMemo(() => ({ open, prepare }), [open, prepare]);
}
