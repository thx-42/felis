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

/** The shared workspace the tour walks through, with no private conversations. */
const sharedWorkspace = {
  id: "w1",
  name: "Maison",
  icon: "M",
  color: "#7b93ff",
  cat: null,
  locale: "fr",
  timezone: "Europe/Paris",
  avatarUrl: null,
};

async function atSharedThread() {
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
    workspaces: [sharedWorkspace],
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
  return { root, router };
}

async function clickButton(label: string): Promise<void> {
  const button = [...document.querySelectorAll("button")].find(
    (entry) => entry.textContent === label,
  );
  expect(button).toBeDefined();
  await act(async () => {
    button?.click();
  });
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

test("starting from a shared workspace thread with no DMs stays put on a workspace step", async () => {
  markArrival(localStorage);
  const { router } = await atSharedThread();
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  // Advance: intro -> dm -> workspace -> rooms (the first workspace-view step).
  await clickButton("C’est parti");
  await clickButton("Suivant");
  await clickButton("Suivant");
  // Already inside the shared workspace: no bounce to /w/w1, no loop back.
  expect(router.state.location.pathname).toBe("/w/w1/t/t1");
});
