// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceIngest } from "./workspace-ingest.tsx";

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

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function show(): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = document.createElement("div");
  document.body.append(root);
  const instance = createRoot(root);
  roots.push(instance);
  await act(async () => {
    instance.render(
      <QueryClientProvider client={client}>
        <WorkspaceIngest workspaceId="ws1" />
      </QueryClientProvider>,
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

function inputOf(root: HTMLElement): HTMLInputElement | null {
  return root.querySelector<HTMLInputElement>("#library-confidence");
}

async function fill(root: HTMLElement, value: string): Promise<void> {
  const input = inputOf(root);
  expect(input).not.toBeNull();
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit(root: HTMLElement): Promise<void> {
  const form = root.querySelector("form");
  expect(form).not.toBeNull();
  await act(async () => {
    form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
}

type Call = { method: string; url: string; body?: unknown };

function stubLibrary(
  confidence: () => Promise<Response> | Response,
  onPut: (body: unknown) => Response,
): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://localhost");
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({
      method,
      url: url.pathname,
      ...(body === undefined ? {} : { body }),
    });
    if (url.pathname.endsWith("/library/documents")) {
      return json({ documents: [] });
    }
    if (url.pathname.endsWith("/library/confidence")) {
      return method === "PUT" ? onPut(body) : confidence();
    }
    return json({ code: "NOT_FOUND", message: "not found" }, 404);
  });
  return calls;
}

test("shows the loading state, then the saved threshold", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  stubLibrary(
    () => pending,
    () => json({ threshold: 85 }),
  );
  const root = await show();
  expect(root.textContent).toContain("Chargement…");
  expect(inputOf(root)).toBeNull();
  await act(async () => {
    resolve(json({ threshold: 85 }));
  });
  await waitFor(() => inputOf(root)?.value === "85");
  expect(root.textContent).toContain("Seuil de validation automatique");
  expect(root.textContent).toContain("%");
});

test("saves the threshold without starting the ingestion", async () => {
  const calls = stubLibrary(
    () => json({ threshold: 85 }),
    (body) => json({ threshold: (body as { threshold: number }).threshold }),
  );
  const root = await show();
  await waitFor(() => inputOf(root)?.value === "85");
  await fill(root, "70");
  await submit(root);
  await waitFor(() => root.textContent?.includes("Seuil enregistré") ?? false);
  const writes = calls.filter((call) => call.method !== "GET");
  expect(writes).toEqual([
    {
      method: "PUT",
      url: "/api/workspaces/ws1/library/confidence",
      body: { threshold: 70 },
    },
  ]);
  expect(calls.some((call) => call.url.includes("documents/retry-all"))).toBe(
    false,
  );
  expect(calls.some((call) => call.url.includes("/knowledge"))).toBe(false);
});

test("refuses a threshold outside 1 to 100 and sends nothing", async () => {
  const calls = stubLibrary(
    () => json({ threshold: 85 }),
    (body) => json({ threshold: (body as { threshold: number }).threshold }),
  );
  const root = await show();
  await waitFor(() => inputOf(root)?.value === "85");
  for (const invalid of ["0", "101", "85.5", ""]) {
    await fill(root, invalid);
    expect(inputOf(root)?.getAttribute("aria-invalid")).toBe("true");
    expect(root.textContent).toContain(
      "Choisis un nombre entier entre 1 et 100.",
    );
    const button = root.querySelector<HTMLButtonElement>("button[type=submit]");
    expect(button?.disabled).toBe(true);
    await submit(root);
  }
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});

test("shows the server's error when saving fails", async () => {
  stubLibrary(
    () => json({ threshold: 85 }),
    () =>
      json(
        { code: "VALIDATION", message: "Le seuil doit être entre 1 et 100." },
        400,
      ),
  );
  const root = await show();
  await waitFor(() => inputOf(root)?.value === "85");
  await fill(root, "70");
  await submit(root);
  await waitFor(
    () =>
      root.textContent?.includes("Le seuil doit être entre 1 et 100.") ?? false,
  );
  expect(root.textContent).not.toContain("Seuil enregistré");
});
