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
import { afterEach, expect, test, vi } from "vitest";
import { FilesTab } from "./files-tab.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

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
  noteCount: 0,
  people: [],
  classifiedBy: null,
};

const detail: DocumentDetail = {
  ...summary,
  summary: "Facture d’électricité.",
  data: [{ key: "Montant", value: "120 €", where: "p. 1" }],
  notes: [],
  text: "Facture EDF garantie pièce 2 ans",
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

test("a search hit says where it was found and marks the searched word", async () => {
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) return json(detail);
    const query = url.searchParams.get("q");
    return json({
      documents: [
        query
          ? {
              ...summary,
              hit: {
                where: "notes",
                snippet: "Le technicien garantit la pièce deux ans.",
              },
            }
          : summary,
      ],
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  const search = root.querySelector<HTMLInputElement>('input[type="search"]');
  expect(search).not.toBeNull();
  if (search === null) return;
  await typeInto(search, "garantit");
  await waitFor(
    () => root.textContent?.includes("Trouvé dans une note") ?? false,
  );
  expect(root.textContent).toContain(
    "Trouvé dans une note : Le technicien garantit la pièce deux ans.",
  );
  const mark = root.querySelector("mark");
  expect(mark?.textContent).toBe("garantit");
  expect(
    fetchMock.mock.calls.some(([path]) => String(path).includes("q=garantit")),
  ).toBe(true);
});

test("adding a note posts its body to the document notes route", async () => {
  const notes: DocumentDetail["notes"] = [];
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      notes.push({
        body: "Le technicien s’appelle Karim.",
        by: "Teo",
        at: "2026-03-03",
      });
      return json({ ...detail, notes: [...notes], noteCount: 1 });
    }
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) {
      return json({ ...detail, notes: [...notes], noteCount: notes.length });
    }
    return json({ documents: [{ ...summary, noteCount: notes.length }] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() =>
    [...root.querySelectorAll('[role="tab"]')].some(
      (tab) => tab.textContent === "Notes · 0",
    ),
  );
  const notesTab = [
    ...root.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ].find((tab) => tab.textContent === "Notes · 0");
  await act(async () => notesTab?.click());
  const input = root.querySelector<HTMLInputElement>(
    'input[placeholder="Ajouter une note…"]',
  );
  expect(input).not.toBeNull();
  if (input === null) return;
  await typeInto(input, "Le technicien s’appelle Karim.");
  const form = root.querySelector("form");
  expect(form).not.toBeNull();
  await act(async () => {
    form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  await waitFor(() =>
    fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
  );
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
  const [path, init] = call ?? [];
  expect(path).toBe(
    "/api/workspaces/w1/library/documents/notes?path=documents%2Ffacture.txt",
  );
  expect(JSON.parse(String(init?.body))).toEqual({
    body: "Le technicien s’appelle Karim.",
  });
});

test("a pending document says it is being read", async () => {
  const pending: DocumentDetail = {
    ...summary,
    type: null,
    status: "pending",
    summary: null,
    data: [],
    notes: [],
    text: null,
    read: null,
    pages: 0,
  };
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    return url.pathname.endsWith("/documents/one")
      ? json(pending)
      : json({ documents: [pending] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  await waitFor(() => root.textContent?.includes("Lecture en cours…") ?? false);
  expect(root.textContent).toContain("Lecture en cours…");
});

test("clearing a search that found nothing keeps the search field", async () => {
  const fetchMock = vi.fn(async (path: string) => {
    const url = new URL(path, "http://felis.test");
    if (url.pathname.endsWith("/documents/one")) return json(detail);
    return json({ documents: url.searchParams.has("q") ? [] : [summary] });
  });
  vi.stubGlobal("fetch", fetchMock);
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  const field = () => root.querySelector<HTMLInputElement>('[type="search"]');
  const search = field();
  if (search === null) throw new Error("missing search field");
  await typeInto(search, "zzz");
  await waitFor(() => !root.textContent?.includes("facture.txt"));
  await typeInto(search, "");
  expect(field()).toBe(search);
  await waitFor(() => root.textContent?.includes("facture.txt") ?? false);
  expect(field()).toBe(search);
});

test("many kinds of files are folded, and one filters the list", async () => {
  const types = ["Facture", "facture", ..."ABCDEFGHI"];
  const documents = types.map((type, index) => ({
    ...summary,
    path: `documents/${index}.txt`,
    name: `${index}.txt`,
    type,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json({ documents })),
  );
  const root = await show(<FilesTab workspaceId="w1" file={undefined} />);
  const button = (text: string) =>
    [...root.querySelectorAll("button")].find((one) =>
      one.textContent?.startsWith(text),
    );
  await waitFor(() => button("Facture (2)") !== undefined);
  expect(button("I (1)")).toBeUndefined();
  await act(async () => button("4 autres")?.click());
  expect(button("I (1)")).toBeDefined();
  await act(async () => button("Facture (2)")?.click());
  expect(root.querySelectorAll("li")).toHaveLength(2);
});
