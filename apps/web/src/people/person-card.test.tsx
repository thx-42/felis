// @vitest-environment happy-dom
import type { PersonCardDetail } from "@felis/shared";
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
import {
  circles,
  entityDetail,
  memberDetail,
  summaries,
} from "./person-card-testing.ts";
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

/** Whether the reader manages the workspace. */
let manages = true;

type Call = { url: string; method: string; body: unknown };

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(calls: Call[], notes: PersonCardDetail["notes"]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = new URL(input, "http://felis.test").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      const method = init?.method ?? "GET";
      calls.push({ url: path, method, body });
      if (method === "POST" && path.endsWith("/card-lea/notes")) {
        const text = (body as { body: string }).body;
        const note = {
          id: "n1",
          body: text,
          authorMemberId: "m1",
          at: "2026-12-20T10:05:00.000Z",
        };
        notes.push(note);
        return json({ ...memberDetail, notes: [...notes] });
      }
      if (method === "POST" && path.endsWith("/card-agence/merge")) {
        return json(memberDetail);
      }
      if (path === "/api/workspaces/w1/people-cards") {
        return json({ circles, cards: summaries });
      }
      if (path === "/api/workspaces/w1/people-cards/card-lea") {
        return json({ ...memberDetail, notes: [...notes] });
      }
      if (path === "/api/workspaces/w1/people-cards/card-agence") {
        return json(entityDetail);
      }
      if (path === "/api/workspaces/w1/roles") {
        const members = [{ id: "m1", owner: manages, agent: false }];
        return json({ roles: [], members });
      }
      if (path === "/api/workspaces/w1/sidebar") {
        return json({
          categories: [],
          rooms: [],
          members: [
            { id: "m1", kind: "human", handle: "teo", displayName: "Teo" },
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
      throw new Error(`unexpected ${method} ${path}`);
    }),
  );
}

async function show(
  path: string,
  calls: Call[],
  notes: PersonCardDetail["notes"] = [],
): Promise<HTMLElement> {
  stubFetch(calls, notes);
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
  // A sheet hangs from the page itself, not from where it was opened.
  return document.body;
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

async function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const sheetText = (root: HTMLElement) =>
  root.querySelector("dialog")?.textContent ?? "";

test("adding a note posts it to the card notes route and shows it", async () => {
  const calls: Call[] = [];
  const notes: PersonCardDetail["notes"] = [];
  const root = await show("/w/w1/people?card=card-lea", calls, notes);
  await waitFor(() => sheetText(root).includes("Léa Martin"));
  expect(sheetText(root)).toContain("Notes");
  const input = root.querySelector<HTMLInputElement>(
    'input[placeholder="Ajouter une note sur Léa Martin…"]',
  );
  expect(input).not.toBeNull();
  if (input === null) return;
  await typeInto(input, "Aime le thé vert.");
  const form = input.closest("form");
  expect(form).not.toBeNull();
  await act(async () => {
    form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await waitFor(() =>
    calls.some((call) => call.url.endsWith("/card-lea/notes")),
  );
  const post = calls.find((call) => call.url.endsWith("/card-lea/notes"));
  expect(post?.method).toBe("POST");
  expect(post?.body).toEqual({ body: "Aime le thé vert." });
  await waitFor(() => sheetText(root).includes("Aime le thé vert."));
  expect(sheetText(root)).toContain("Aime le thé vert.");
});

const mergeOf = (root: HTMLElement) =>
  [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "Fusionner avec une autre fiche",
  );

test("who does not manage the workspace is not offered what it refuses", async () => {
  manages = false;
  try {
    const calls: Call[] = [];
    const root = await show("/w/w1/people?card=card-agence", calls);
    await waitFor(() => calls.some((call) => call.url.endsWith("/roles")));
    await waitFor(() => sheetText(root).includes("Agence Durand"));
    expect(mergeOf(root)).toBeUndefined();
  } finally {
    manages = true;
  }
});

test("merging a card posts the chosen target and opens its page", async () => {
  const calls: Call[] = [];
  const root = await show("/w/w1/people?card=card-agence", calls);
  await waitFor(() => mergeOf(root) !== undefined);
  const mergeButton = mergeOf(root);
  expect(mergeButton).toBeDefined();
  await act(async () => mergeButton?.click());
  const mergeDialog = [...root.querySelectorAll("dialog")].find(
    (dialog) => dialog.textContent?.includes("Fiche à garder") ?? false,
  );
  expect(mergeDialog).toBeDefined();
  const target = [...(mergeDialog?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent?.includes("Léa Martin") ?? false,
  );
  expect(target).toBeDefined();
  await act(async () => target?.click());
  const submit = [...(mergeDialog?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === "Fusionner",
  );
  expect(submit).toBeDefined();
  await act(async () => submit?.click());
  await waitFor(() =>
    calls.some((call) => call.url.endsWith("/card-agence/merge")),
  );
  const merge = calls.find((call) => call.url.endsWith("/card-agence/merge"));
  expect(merge?.method).toBe("POST");
  expect(merge?.body).toEqual({ into: "card-lea" });
  await waitFor(
    () =>
      calls.some(
        (call) => call.method === "GET" && call.url.endsWith("/card-lea"),
      ) && root.querySelector("dialog h1")?.textContent === "Léa Martin",
  );
});
