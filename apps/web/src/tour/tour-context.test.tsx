// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { markArrival } from "../onboarding/arrival.ts";
import { TourProvider } from "./tour-context.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mounted: Root[] = [];

beforeEach(() => localStorage.clear());
afterEach(() => {
  for (const root of mounted.splice(0)) act(() => root.unmount());
  document.body.replaceChildren();
});

async function atThread(): Promise<Root> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["me"], {
    user: {
      id: "u1",
      handle: "leo",
      displayName: "Léo",
      description: null,
      avatarUrl: null,
      bannerUrl: null,
      appearance: null,
    },
    workspaces: [],
  });
  client.setQueryData(["agents"], { agents: [] });
  client.setQueryData(["dms"], { dms: [] });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/w/w1/t/t1"] }),
    routeTree: createRootRoute({
      component: () => (
        <TourProvider>
          <div>app</div>
        </TourProvider>
      ),
    }),
  });
  const root = createRoot(document.createElement("div"));
  mounted.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
  return root;
}

test("the arrival marker in a conversation opens the tour and clears the marker", async () => {
  markArrival(localStorage);
  await atThread();
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(localStorage.getItem("felis:arrival")).toBeNull();
});

test("without the arrival marker, no tour opens", async () => {
  await atThread();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});
