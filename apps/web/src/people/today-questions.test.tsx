// @vitest-environment happy-dom
import type { PersonQuestion } from "@felis/shared";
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
import { Today } from "../dms/today.tsx";
import { Dock } from "../shell/dock.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const question: PersonQuestion = {
  id: "q1",
  cardId: "card-lea",
  kind: "fact",
  question:
    "Faut-il retenir ce fait sur Léa ? Anniversaire : 12 mai (source : saisie, confiance 70 %)",
  answer: null,
  answeredByMemberId: null,
  createdAt: "2026-12-20T10:00:00.000Z",
};

type Call = { url: string; method: string; body: unknown };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(
  calls: Call[],
  conflict: boolean,
  shown: PersonQuestion = question,
): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = new URL(input, "http://felis.test").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      const method = init?.method ?? "GET";
      calls.push({ url: path, method, body });
      if (path === "/api/panel") {
        return json({ needs: [], working: [], done: [], next: null });
      }
      if (path === "/api/panel/activity") return json([]);
      if (path === "/api/workspaces/w1/people-cards/questions") {
        return json([shown]);
      }
      if (path === "/api/workspaces/w1/follow-ups") return json([]);
      if (path.endsWith("/questions/q1/answer")) {
        if (conflict) {
          return json(
            {
              code: "ALREADY_DECIDED",
              message: "Cette question a déjà reçu une réponse.",
            },
            409,
          );
        }
        return json({
          ...shown,
          answer: (body as { answer: "yes" | "no" }).answer,
          answeredByMemberId: "m1",
        });
      }
      throw new Error(`unexpected ${method} ${path}`);
    }),
  );
}

async function show(
  calls: Call[],
  conflict = false,
  shown: PersonQuestion = question,
): Promise<HTMLElement> {
  stubFetch(calls, conflict, shown);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <Today workspaceId="w1" />
        <Dock workspaceId="w1" unread={0} />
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

test("a question card in Today sends yes to the answer route", async () => {
  const calls: Call[] = [];
  const root = await show(calls);
  await waitFor(
    () =>
      (root.textContent?.includes("Je note ça ?") ?? false) &&
      (root.textContent?.includes("Faut-il retenir ce fait sur Léa ?") ??
        false),
  );
  expect(root.textContent).toContain("une réponse à donner");
  expect(
    root.querySelector("[data-dock] a[href$='/today'] .m-n")?.textContent,
  ).toBe("1");
  const yes = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "Oui",
  );
  expect(yes).toBeDefined();
  await act(async () => yes?.click());
  await waitFor(() =>
    calls.some((call) => call.url.endsWith("/questions/q1/answer")),
  );
  const answer = calls.find((call) =>
    call.url.endsWith("/questions/q1/answer"),
  );
  expect(answer?.method).toBe("POST");
  expect(answer?.body).toEqual({ answer: "yes" });
});

test("a match question shows its own title", async () => {
  const calls: Call[] = [];
  const matchQuestion: PersonQuestion = {
    ...question,
    kind: "match",
    question: "« Theo BADOU », c'est Teo Babou ? (une lettre de différence)",
  };
  const root = await show(calls, false, matchQuestion);
  await waitFor(
    () => root.textContent?.includes("C'est la même personne ?") ?? false,
  );
  expect(root.textContent).not.toContain("Je note ça ?");
});

test("a 409 answer says it was already answered", async () => {
  const calls: Call[] = [];
  const root = await show(calls, true);
  await waitFor(() => root.textContent?.includes("Je note ça ?") ?? false);
  expect(root.textContent).toContain("une réponse à donner");
  expect(
    root.querySelector("[data-dock] a[href$='/today'] .m-n")?.textContent,
  ).toBe("1");
  const yes = [...root.querySelectorAll("button")].find(
    (button) => button.textContent === "Oui",
  );
  expect(yes).toBeDefined();
  await act(async () => yes?.click());
  await waitFor(() => root.textContent?.includes("Déjà répondu") ?? false);
  expect(root.textContent).toContain("Déjà répondu");
});
