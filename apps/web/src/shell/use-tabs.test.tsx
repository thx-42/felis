// @vitest-environment happy-dom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { TabsProvider, useTabs } from "./use-tabs.tsx";

afterEach(() => vi.unstubAllGlobals());

function OpenTabs() {
  return (
    <p>
      {useTabs()
        .state.tabs.map((tab) => tab.href)
        .join()}
    </p>
  );
}

test("the app opens on a phone over plain http, where crypto has no randomUUID", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("crypto", {
    getRandomValues: crypto.getRandomValues.bind(crypto),
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <TabsProvider userId="u1">
          <OpenTabs />
        </TabsProvider>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  const page = document.createElement("div");
  const root = createRoot(page);
  await act(async () => root.render(<RouterProvider router={router} />));
  expect(page.textContent).toBe("/");
  await act(async () => root.unmount());
});
