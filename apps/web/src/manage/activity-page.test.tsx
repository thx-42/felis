// @vitest-environment happy-dom
import type { ActivityItem } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { ActivityPage } from "./activity-page.tsx";
import type { People } from "./queries.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const people: People = {
  self: "h1",
  members: [
    { id: "h1", kind: "human", handle: "leo", displayName: "Léo" },
    { id: "h2", kind: "human", handle: "camille", displayName: "Camille" },
    { id: "a1", kind: "agent", handle: "ada", displayName: "Ada" },
  ],
  book: {
    roles: [],
    members: [
      { id: "h1", owner: true, agent: false },
      { id: "h2", owner: false, agent: false },
      { id: "a1", owner: false, agent: true },
    ],
  },
  nameOf: (id) =>
    id === "h1" ? "Léo" : id === "h2" ? "Camille" : id === "a1" ? "Ada" : "",
};

function item(overrides: Partial<ActivityItem>): ActivityItem {
  return {
    id: "tool:1",
    at: new Date().toISOString(),
    kind: "tool",
    agentMemberId: "a1",
    forMemberId: null,
    summaryKey: "tool",
    summaryParams: { tool: "Agenda" },
    allowedBy: { type: "rule" },
    before: null,
    after: null,
    ...overrides,
  };
}

type Page = { items: ActivityItem[]; next: string | null };

function stubActivity(answer: (url: URL) => Page): string[] {
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      requests.push(url.pathname + url.search);
      return new Response(JSON.stringify(answer(url)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return requests;
}

async function show(node: ReactNode): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <QueryClientProvider client={client}>{node}</QueryClientProvider>,
    );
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

function page() {
  return show(
    <ActivityPage workspaceId="ws1" people={people} onBack={() => undefined} />,
  );
}

test("groups lines by day and translates their sentence", async () => {
  const today = new Date();
  today.setHours(10, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  stubActivity(() => ({
    items: [
      item({
        id: "change:1",
        at: today.toISOString(),
        kind: "calendar",
        forMemberId: "h1",
        summaryKey: "calendarCreated",
        summaryParams: { title: "Dentiste" },
      }),
      item({
        id: "change:2",
        at: yesterday.toISOString(),
        kind: "denied",
        summaryKey: "denied",
        summaryParams: { tool: "Mail" },
        allowedBy: null,
      }),
    ],
    next: null,
  }));
  const root = await page();
  await waitFor(() => root.textContent?.includes("Dentiste") ?? false);
  const text = root.textContent ?? "";
  expect(text).toContain("Aujourd’hui");
  expect(text).toContain("Hier");
  expect(text.indexOf("Aujourd’hui")).toBeLessThan(text.indexOf("Hier"));
  expect(text).toContain("Ada a ajouté « Dentiste » à l’agenda");
  expect(text).toContain("pour Léo · Ses propres droits");
  expect(text).toContain("Ada n’a pas pu utiliser Mail (refusé)");
  expect(text).toContain("sans demande");
});

test("clicking a line unfolds its before and after, then folds it", async () => {
  stubActivity(() => ({
    items: [
      item({
        id: "change:1",
        kind: "memory",
        summaryKey: "memoryUpdated",
        summaryParams: { text: "Léa" },
        before: { allergy: null },
        after: { allergy: "arachides" },
      }),
    ],
    next: null,
  }));
  const root = await page();
  await waitFor(() => root.textContent?.includes("Léa") ?? false);
  expect(root.textContent).toContain("voir le détail");
  expect(root.textContent).not.toContain("Avant :");
  const line = [...root.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("a mis à jour"),
  );
  expect(line).toBeDefined();
  await act(async () => {
    line?.click();
  });
  expect(root.textContent).toContain("Avant :");
  expect(root.textContent).toContain('"allergy": "arachides"');
  expect(root.textContent).toContain("Après :");
  await act(async () => {
    line?.click();
  });
  expect(root.textContent).not.toContain("Avant :");
});

test("choosing a kind changes the kind parameter of the request", async () => {
  const requests = stubActivity(() => ({ items: [], next: null }));
  const root = await page();
  await waitFor(() => requests.length > 0);
  expect(requests.every((path) => !path.includes("kind="))).toBe(true);
  const denied = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "Refusé",
  );
  expect(denied).toBeDefined();
  await act(async () => {
    denied?.click();
  });
  await waitFor(() =>
    requests.some(
      (path) =>
        new URL(path, "http://localhost").searchParams.get("kind") === "denied",
    ),
  );
  await waitFor(
    () => root.textContent?.includes("Rien pour ce filtre.") ?? false,
  );
  expect(denied?.getAttribute("aria-pressed")).toBe("true");
  expect(root.textContent).toContain("Rien pour ce filtre.");
});
