// Shared by the Files tab tests: a router and query client around a node, a
// fake fetch's JSON reply, and the files the tests start from.
import type { DocumentDetail, DocumentSummary } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, vi } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

/**
 * Called by each test file: a hook set at this module's top would run for the
 * first file alone when several share a worker.
 */
export function cleanBetweenTests() {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    act(() => {
      for (const root of roots.splice(0)) root.unmount();
    });
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });
}

export const summary: DocumentSummary = {
  path: "documents/facture.txt",
  name: "facture.txt",
  title: null,
  addedBy: "Teo",
  mediaType: "text/plain",
  type: "Facture",
  date: "2026-03-02",
  status: "read",
  stage: "done",
  problem: null,
  position: null,
  noteCount: 0,
  people: [],
  classifiedBy: "Moka",
};

export const detail: DocumentDetail = {
  ...summary,
  summary: "Facture d’électricité.",
  data: [],
  notes: [],
  parties: [],
  next: null,
  text: "Facture EDF",
  read: "plain",
  pages: 0,
};

export function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

export async function show(node: ReactNode): Promise<HTMLElement> {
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

export async function waitFor(check: () => boolean): Promise<void> {
  await vi.waitFor(
    async () => {
      await act(async () => undefined);
      expect(check()).toBe(true);
    },
    { timeout: 2_000, interval: 10 },
  );
}

export function buttonByText(
  root: HTMLElement,
  text: string,
): HTMLButtonElement {
  const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (entry) => entry.textContent === text,
  );
  if (button === undefined) throw new Error(`no button ${text}`);
  return button;
}

/** Opens a ⋯ menu and picks one of its entries, which live outside the page's root. */
export async function pickInMenu(trigger: Element | null, entry: string) {
  await act(async () => {
    trigger?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
  const found = () =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (one) => one.textContent === entry,
    );
  await waitFor(() => found() !== undefined);
  await act(async () => found()?.click());
}
