// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { threadQuery } from "../chat/thread-query.ts";
import { useOpenWorkspace } from "./open-workspace.ts";
import { sidebarQuery } from "./queries.ts";
import { quietRoom } from "./testing-room.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Opener = ReturnType<typeof useOpenWorkspace>;

/** Someone on `/w/a`, with everything of the workspace `b` already loaded. */
async function atWorkspaceA() {
  const client = new QueryClient();
  client.setQueryData(sidebarQuery("b").queryKey, {
    rooms: [{ id: "r", mainThreadId: "main", ...quietRoom, threads: [] }],
    categories: [],
    members: [],
  });
  client.setQueryData(threadQuery("main").queryKey, {});
  let opener: Opener | undefined;
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/w/a"] }),
    routeTree: createRootRoute({
      component: () => {
        opener = useOpenWorkspace();
        return null;
      },
      notFoundComponent: () => null,
    }),
  });
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
  if (opener === undefined) throw new Error("The page was not rendered");
  return { router, open: opener.open, leave: () => act(() => root.unmount()) };
}

test("a redirect of the page being left does not cancel the click", async () => {
  const { router, open, leave } = await atWorkspaceA();
  await act(async () => {
    const opened = open("b");
    router.history.replace("/w/a/t/first");
    await opened;
  });
  expect(router.history.location.pathname).toBe("/w/b/t/main");
  leave();
});

test("going elsewhere meanwhile wins over the opening", async () => {
  const { router, open, leave } = await atWorkspaceA();
  await act(async () => {
    const opened = open("b");
    router.history.push("/agents");
    await opened;
  });
  expect(router.history.location.pathname).toBe("/agents");
  leave();
});
