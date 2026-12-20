// @vitest-environment happy-dom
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
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FilesTab } from "./files-tab.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

beforeEach(() => localStorage.clear());

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const summary: DocumentSummary = {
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
  people: [],
  classifiedBy: "Moka",
};

const detail: DocumentDetail = {
  ...summary,
  summary: "Facture d’électricité.",
  data: [],
  notes: [],
  text: "Facture EDF",
  read: "plain",
  pages: 0,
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

function buttonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const button = [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (entry) => entry.textContent === text,
  );
  if (button === undefined) throw new Error(`no button ${text}`);
  return button;
}

test("the list shows a queued file's place and a failed file as unreadable", async () => {
  const queued: DocumentSummary = {
    ...summary,
    path: "documents/attente.txt",
    name: "attente.txt",
    type: null,
    status: "pending",
    stage: "queued",
    problem: null,
    position: 2,
    classifiedBy: null,
  };
  const failed: DocumentSummary = {
    ...summary,
    path: "documents/casse.pdf",
    name: "casse.pdf",
    mediaType: "application/pdf",
    type: null,
    status: "failed",
    stage: "failed",
    problem: "damaged",
    position: null,
    classifiedBy: null,
  };
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) {
      return json({ ...detail, ...queued, summary: null, text: null });
    }
    return json({ documents: [queued, failed] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => root.textContent?.includes("En attente · n° 2") ?? false);
  expect(root.textContent).toContain("Illisible");
  expect(root.querySelector(".animate-pulse")).not.toBeNull();
});

test("a stopped reading says why and retry posts to the retry route", async () => {
  const stopped: DocumentDetail = {
    ...detail,
    path: "documents/compte-rendu.txt",
    name: "compte-rendu.txt",
    stage: "textOnly",
    status: "read",
    problem: "agentFailed",
  };
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      return new Response(null, { status: 202 });
    }
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) return json(stopped);
    return json({ documents: [stopped] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => root.textContent?.includes("Relire") ?? false);
  expect(root.textContent).toContain(
    "L’agent n’a pas réussi à le lire (modèle indisponible ?). Relancez la lecture.",
  );
  await act(async () => buttonByText(root, "Relire").click());
  await waitFor(() =>
    fetchMock.mock.calls.some(
      ([, init]) => (init as RequestInit | undefined)?.method === "POST",
    ),
  );
  const call = fetchMock.mock.calls.find(
    ([, init]) => (init as RequestInit | undefined)?.method === "POST",
  );
  expect(call?.[0]).toBe(
    "/api/workspaces/w1/library/documents/retry?path=documents%2Fcompte-rendu.txt",
  );
});

test("the grid shows an image preview and a paper tile, and remembers its choice", async () => {
  const photo: DocumentSummary = {
    ...summary,
    path: "documents/photo.png",
    name: "photo.png",
    mediaType: "image/png",
    type: "Photo",
  };
  const pdf: DocumentSummary = {
    ...summary,
    path: "documents/contrat.pdf",
    name: "contrat.pdf",
    mediaType: "application/pdf",
    type: "Contrat",
  };
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) {
      return json({
        ...detail,
        ...photo,
        summary: null,
        text: null,
        read: null,
      });
    }
    return json({ documents: [photo, pdf] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(
    () => root.querySelector('button[aria-label="Grille"]') !== null,
  );
  const grid = root.querySelector<HTMLButtonElement>(
    'button[aria-label="Grille"]',
  );
  await act(async () => grid?.click());
  await waitFor(() => root.querySelector("img") !== null);
  expect(root.querySelector("img")?.getAttribute("src")).toBe(
    "/api/workspaces/w1/library/documents/file?path=documents%2Fphoto.png",
  );
  expect(root.textContent).toContain("PDF");
  expect(localStorage.getItem("felis.library.filesLayout")).toBe("grid");

  const again = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => again.querySelector("img") !== null);
  expect(
    again
      .querySelector('button[aria-label="Grille"]')
      ?.getAttribute("aria-pressed"),
  ).toBe("true");
});
