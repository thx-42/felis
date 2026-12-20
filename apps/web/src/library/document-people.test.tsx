// @vitest-environment happy-dom
import type { DocumentDetail, PersonCardSummary } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { FileInfo } from "./file-info.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const linked: DocumentDetail = {
  path: "documents/facture.txt",
  name: "facture.txt",
  mediaType: "text/plain",
  type: "Facture",
  date: "2026-03-02",
  status: "read",
  stage: "done",
  problem: null,
  position: null,
  noteCount: 0,
  people: [{ cardId: "card-lea", name: "Léa Martin", kind: "member" }],
  classifiedBy: "Félix",
  summary: "Facture d’électricité.",
  data: [],
  notes: [],
  text: "Facture",
  read: "plain",
  pages: 0,
};

const cards: PersonCardSummary[] = [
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
    id: "card-agence",
    kind: "company",
    name: "Agence Durand",
    circleId: "c1",
    status: "provisional",
    memberId: null,
    originDocPath: "documents/devis.pdf",
    createdByMemberId: "m1",
    createdAt: "2026-12-20T09:20:00.000Z",
  },
];

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function findButton(
  root: HTMLElement,
  label: string,
): HTMLButtonElement | undefined {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === label,
  );
}

async function show(node: ReactNode): Promise<HTMLElement> {
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <QueryClientProvider
          client={
            new QueryClient({
              defaultOptions: { queries: { retry: false } },
            })
          }
        >
          {node}
        </QueryClientProvider>
      ),
    }),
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

test("editing a document's people sends the checked card ids", async () => {
  const puts: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = new URL(input, "http://felis.test").pathname;
      const method = init?.method ?? "GET";
      if (
        method === "PUT" &&
        path === "/api/workspaces/w1/library/documents/people"
      ) {
        const body: unknown =
          typeof init?.body === "string" ? JSON.parse(init.body) : null;
        puts.push({ path, body });
        return json(linked);
      }
      if (path === "/api/workspaces/w1/people-cards") {
        return json({
          circles: [{ id: "c1", name: "Famille", position: 0 }],
          cards,
        });
      }
      if (path === "/api/workspaces/w1/library/documents/one") {
        return json(linked);
      }
      throw new Error(`unexpected ${method} ${path}`);
    }),
  );
  const root = await show(<FileInfo scope="w1" doc={linked} query="" />);
  await waitFor(
    () => root.textContent?.includes("✦ Classé par Félix") ?? false,
  );
  expect(root.textContent).toContain("Léa Martin");
  await act(async () => findButton(root, "Modifier")?.click());
  await waitFor(
    () => root.querySelector('input[value="card-agence"]') !== null,
  );
  const lea = root.querySelector<HTMLInputElement>('input[value="card-lea"]');
  const agence = root.querySelector<HTMLInputElement>(
    'input[value="card-agence"]',
  );
  expect(lea?.checked).toBe(true);
  expect(agence?.checked).toBe(false);
  await act(async () => {
    lea?.click();
    agence?.click();
  });
  await act(async () => findButton(root, "Enregistrer")?.click());
  await waitFor(() => puts.length > 0);
  expect(puts[0]).toEqual({
    path: "/api/workspaces/w1/library/documents/people",
    body: { path: "documents/facture.txt", people: ["card-agence"] },
  });
});
