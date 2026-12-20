// @vitest-environment happy-dom
import type {
  LibraryGraph,
  PersonCardDetail,
  PersonCardDocument,
} from "@felis/shared";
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
import { CardDocuments } from "./card-documents.tsx";
import { CardLinks } from "./card-links.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const documents: PersonCardDocument[] = [
  {
    path: "documents/facture-edf.pdf",
    name: "facture-edf.pdf",
    type: "Facture",
    date: "2026-03-02",
  },
  {
    path: "documents/bail.pdf",
    name: "bail.pdf",
    type: "Bail",
    date: "2026-01-10",
  },
];

const card: PersonCardDetail = {
  id: "card-lea",
  kind: "member",
  name: "Léa Martin",
  circleId: "c1",
  status: "confirmed",
  memberId: "m2",
  originDocPath: null,
  createdByMemberId: null,
  createdAt: "2026-12-20T09:00:00.000Z",
  facts: [],
  notes: [],
  names: [],
  aliases: [],
  documents,
};

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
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

test("the documents list filters a card's documents by type", async () => {
  const root = await show(<CardDocuments workspaceId="w1" card={card} />);
  expect(root.textContent).toContain("facture-edf.pdf");
  expect(root.textContent).toContain("bail.pdf");
  const filters = [
    ...root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
  ];
  expect(filters.some((button) => button.textContent === "Tous")).toBe(true);
  const bailFilter = filters.find((button) => button.textContent === "Bail");
  expect(bailFilter).toBeDefined();
  await act(async () => bailFilter?.click());
  expect(root.textContent).toContain("bail.pdf");
  expect(root.textContent).not.toContain("facture-edf.pdf");
  const allFilter = filters.find((button) => button.textContent === "Tous");
  await act(async () => allFilter?.click());
  expect(root.textContent).toContain("facture-edf.pdf");
});

test("the link graph draws a square per document and a circle per relative", async () => {
  const graph: LibraryGraph = {
    nodes: [
      {
        id: "person:card-lea",
        path: null,
        title: "Léa Martin",
        kind: "person",
      },
      {
        id: "facture-edf.pdf",
        path: "documents/facture-edf.pdf",
        title: "facture-edf.pdf",
        kind: "document",
      },
      {
        id: "person:card-agence",
        path: null,
        title: "Agence Durand",
        kind: "person",
      },
    ],
    edges: [
      { from: "person:card-lea", to: "facture-edf.pdf" },
      { from: "person:card-lea", to: "person:card-agence" },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json(graph)),
  );
  const root = await show(<CardLinks workspaceId="w1" card={card} />);
  await waitFor(
    () => root.querySelector('svg [data-kind="document"]') !== null,
  );
  expect(root.querySelectorAll('svg [data-kind="document"]')).toHaveLength(1);
  expect(root.querySelectorAll('svg [data-kind="person"]')).toHaveLength(1);
  expect(root.textContent).toContain("Agence Durand");
  expect(root.textContent).toContain("À quoi sert ce graphe");
});
