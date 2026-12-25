// @vitest-environment happy-dom
import type { PersonCardList } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { PeoplePage } from "./people-page.tsx";
import { peopleSearchSchema } from "./search.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const list: PersonCardList = {
  circles: [
    { id: "c1", name: "Famille", position: 0 },
    { id: "c2", name: "Location du studio", position: 1 },
  ],
  cards: [
    {
      id: "card-lea",
      kind: "member",
      name: "Léa Martin",
      circleId: "c1",
      status: "confirmed",
      memberId: "m2",
      originDocPath: null,
      createdByMemberId: null,
      createdAt: "2026-12-20T09:00:00.000Z",
    },
    {
      id: "card-plombier",
      kind: "company",
      name: "Plomberie Durand",
      circleId: "c2",
      status: "provisional",
      memberId: null,
      originDocPath: "documents/facture.jpg",
      createdByMemberId: "m1",
      createdAt: "2026-12-20T09:30:00.000Z",
    },
  ],
};

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const path = new URL(input, "http://felis.test").pathname;
      if (path === "/api/workspaces/w1/people-cards") return json(list);
      if (path === "/api/workspaces/w1/sidebar") {
        return json({
          categories: [],
          rooms: [],
          members: [
            {
              id: "m1",
              kind: "human",
              handle: "teo",
              displayName: "Teo",
            },
            {
              id: "m2",
              kind: "human",
              handle: "lea",
              displayName: "Léa Martin",
            },
          ],
        });
      }
      if (path === "/api/me") {
        return json({
          user: {
            id: "u1",
            handle: "teo",
            displayName: "Teo",
            description: null,
            avatarUrl: null,
            bannerUrl: null,
            appearance: null,
          },
          workspaces: [],
        });
      }
      throw new Error(`unexpected ${path}`);
    }),
  );
}

async function show(path: string): Promise<HTMLElement> {
  stubFetch();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <Outlet />
      </QueryClientProvider>
    ),
  });
  const peopleRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/w/$workspaceId/people",
    validateSearch: (search) => peopleSearchSchema.parse(search),
    component: function PeopleRoute() {
      const { workspaceId } = peopleRoute.useParams();
      return <PeoplePage workspaceId={workspaceId} />;
    },
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: rootRoute.addChildren([peopleRoute]),
  });
  await router.load();
  const root = document.createElement("div");
  document.body.append(root);
  const instance = createRoot(root);
  roots.push(instance);
  await act(async () => {
    instance.render(<RouterProvider router={router} />);
  });
  return root;
}

async function waitFor(check: () => boolean): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      expect(check()).toBe(true);
    },
    { timeout: 2_000, interval: 10 },
  );
}

test("lists cards with their circle and filters them with the circle buttons", async () => {
  const root = await show("/w/w1/people");
  await waitFor(
    () =>
      (root.textContent?.includes("Léa Martin") ?? false) &&
      (root.textContent?.includes("Plomberie Durand") ?? false),
  );
  const rows = [...root.querySelectorAll("button")].filter(
    (button) =>
      (button.textContent?.includes("Léa Martin") ?? false) ||
      (button.textContent?.includes("Plomberie Durand") ?? false),
  );
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain("Léa Martin");
  expect(rows[0]?.textContent).toContain("Famille");
  expect(rows[1]?.textContent).toContain("Plomberie Durand");
  expect(rows[1]?.textContent).toContain("Location du studio");
  expect(root.textContent).toContain("À vérifier");
  expect(root.textContent).toContain("Entreprise");
  expect(root.textContent).toContain("D’après « documents/facture.jpg »");

  const filter = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "Location du studio",
  );
  expect(filter).toBeDefined();
  await act(async () => filter?.click());
  await waitFor(() => !(root.textContent?.includes("Léa Martin") ?? true));
  expect(root.textContent).toContain("Plomberie Durand");
  const filteredRows = [...root.querySelectorAll("button")].filter(
    (button) =>
      (button.textContent?.includes("Léa Martin") ?? false) ||
      (button.textContent?.includes("Plomberie Durand") ?? false),
  );
  expect(filteredRows).toHaveLength(1);
  expect(filteredRows[0]?.textContent).toContain("Location du studio");
  expect(filter?.getAttribute("aria-pressed")).toBe("true");
});
