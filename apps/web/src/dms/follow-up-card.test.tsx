// @vitest-environment happy-dom
import type { FollowUp } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { FollowUpCard } from "./follow-up-card.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

type Call = { url: string; method: string; body: unknown };

const proposed: FollowUp = {
  id: "f1",
  status: "proposed",
  title: "Répondre à la CAF",
  document: {
    path: "documents/courrier-caf.txt",
    name: "courrier-caf.txt",
  },
  dueDate: "2027-01-15",
  dueConfidence: 95,
  replyTo: "caf@example.test",
  question: null,
  draft: null,
  draftOffered: false,
  replyConfidence: 85,
  done: { calendar: null, reminder: false, mail: false },
};

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(calls: Call[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://felis.test").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      // Other files share this worker: a late request of theirs is not counted.
      if (url.startsWith("/api/follow-ups/")) {
        calls.push({ url, method: init?.method ?? "GET", body });
      }
      if (url === "/api/follow-ups/f1/draft") {
        return json({ ...proposed, draft: "Bonjour," });
      }
      if (url === "/api/follow-ups/f1/decide") {
        return json({
          ...proposed,
          status: "done",
          done: { calendar: "chosen", reminder: true, mail: true },
        });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
}

async function show(
  calls: Call[],
  followUp: FollowUp = proposed,
): Promise<HTMLElement> {
  stubFetch(calls);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <FollowUpCard workspaceId="w1" followUp={followUp} />
      </QueryClientProvider>
    ),
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/w/w1/today"] }),
    routeTree: rootRoute,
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

test("the card sends the checked actions on C’est parti", async () => {
  const calls: Call[] = [];
  const root = await show(calls);
  await waitFor(
    () => root.textContent?.includes("Je m’occupe de la suite ?") ?? false,
  );
  expect(root.textContent).toContain("Répondre à la CAF");
  expect(root.textContent).toContain("courrier-caf.txt");
  expect(root.textContent).toContain("adresse à vérifier");
  const start = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "C’est parti",
  );
  expect(start).toBeDefined();
  await act(async () => start?.click());
  await waitFor(() =>
    calls.some((call) => call.url === "/api/follow-ups/f1/decide"),
  );
  expect(calls).toContainEqual({
    url: "/api/follow-ups/f1/decide",
    method: "POST",
    body: { calendar: true, reminder: true, mail: true },
  });
});

const button = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll("button")].find((one) => one.textContent === label);

test("a ready draft is shown to correct, and goes with the mail", async () => {
  const calls: Call[] = [];
  const root = await show(calls, { ...proposed, draft: "Bonjour,\nMerci." });
  await waitFor(() => root.querySelector("textarea") !== null);
  const area = root.querySelector("textarea");
  if (!area) throw new Error("missing draft");
  expect(area.value).toBe("Bonjour,\nMerci.");
  const set = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    set?.call(area, "Bonjour,\nÀ mardi.");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button(root, "C’est parti")?.click());
  await waitFor(() => calls.length > 0);
  expect(calls[0]?.body).toEqual({
    calendar: true,
    reminder: true,
    mail: true,
    draft: "Bonjour,\nÀ mardi.",
  });
});

test("an offered draft is only written after a click", async () => {
  const calls: Call[] = [];
  const root = await show(calls, { ...proposed, draftOffered: true });
  const label = "Prépare-moi un brouillon";
  await waitFor(() => button(root, label) !== undefined);
  expect(calls).toEqual([]);
  await act(async () => button(root, label)?.click());
  await waitFor(() => calls.some((call) => call.url.endsWith("/f1/draft")));
});
