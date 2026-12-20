// @vitest-environment happy-dom
import type { Intake } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceIntake } from "./workspace-intake.tsx";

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

const config: Intake = {
  scanner: true,
  mail: "important",
  sensorId: "11111111-1111-4111-8111-111111111111",
  roomId: "22222222-2222-4222-8222-222222222222",
  paused: false,
  dailyLimit: 20,
  mailSince: null,
};

const view = {
  config,
  rooms: [{ id: "22222222-2222-4222-8222-222222222222", name: "Général" }],
  sensors: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Boîte contact" },
  ],
  directory: "/data/workspaces/ws1/scanner",
  backfill: null,
  imported: 12,
  pending: 2,
  failed: 1,
};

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
        <WorkspaceIntake workspaceId="ws1" />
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

async function fill(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (one) => one.textContent === text,
  );

const toggle = (root: HTMLElement, label: string) =>
  root.querySelector<HTMLButtonElement>(
    `button[role=switch][aria-label="${label}"]`,
  );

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

function stub(
  onGet: () => Promise<Response> | Response,
  onPut: (body: Intake) => Response,
): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://felis.test");
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({
      method,
      url: url.pathname,
      ...(body === undefined ? {} : { body }),
    });
    if (url.pathname.endsWith("/library/intake"))
      return method === "PUT" ? onPut(body as Intake) : onGet();
    return json({ code: "NOT_FOUND", message: "not found" }, 404);
  });
  return calls;
}

test("shows the loaded intake settings, statistics and warnings", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  stub(
    () => pending,
    () => json(view),
  );
  const root = await show();
  expect(root.textContent).toContain("Chargement…");
  await act(async () => resolve(json(view)));
  await waitFor(
    () =>
      root.querySelector<HTMLInputElement>("#intake-directory")?.value ===
      view.directory,
  );
  const directory = root.querySelector<HTMLInputElement>("#intake-directory");
  expect(directory?.readOnly).toBe(true);
  expect(root.textContent).toContain("Importés");
  expect(root.textContent).toContain("12");
  expect(root.textContent).toContain("modèle payant");
  expect(root.textContent).toContain("accessibles à tout l’espace de travail");
  expect(root.textContent).toContain("retire les preuves déjà importées");
  expect(toggle(root, "Scanner un dossier")?.getAttribute("aria-checked")).toBe(
    "true",
  );
  expect(toggle(root, "Mettre en pause")?.getAttribute("aria-checked")).toBe(
    "false",
  );
  expect(
    root.querySelector<HTMLInputElement>("#intake-daily-limit")?.value,
  ).toBe("20");
  expect(button(root, "Important")?.getAttribute("aria-pressed")).toBe("true");
  expect(
    root.querySelector('button[aria-label="Capteur mail : Boîte contact"]'),
  ).not.toBeNull();
  expect(
    root.querySelector('button[aria-label="Salon public : Général"]'),
  ).not.toBeNull();
});

test("saves scanner, mail filter, pause and quota with PUT and shows the new statistics", async () => {
  const calls = stub(
    () => json(view),
    (body) =>
      json({ ...view, config: body, imported: 13, pending: 0, failed: 0 }),
  );
  const root = await show();
  await waitFor(() => toggle(root, "Scanner un dossier") !== null);
  await act(async () => toggle(root, "Scanner un dossier")?.click());
  await act(async () => toggle(root, "Mettre en pause")?.click());
  await act(async () => button(root, "Tout")?.click());
  const limit = root.querySelector<HTMLInputElement>("#intake-daily-limit");
  expect(limit).not.toBeNull();
  if (!limit) return;
  await fill(limit, "35");
  await submit(root);
  await waitFor(
    () => calls.filter((call) => call.method === "PUT").length === 1,
  );
  expect(calls.find((call) => call.method === "PUT")).toEqual({
    method: "PUT",
    url: "/api/workspaces/ws1/library/intake",
    body: {
      scanner: false,
      mail: "all",
      sensorId: config.sensorId,
      roomId: config.roomId,
      paused: true,
      dailyLimit: 35,
      mailSince: null,
    },
  });
  await waitFor(
    () => root.textContent?.includes("Entrées enregistrées") ?? false,
  );
  expect(root.textContent).toContain("13");
});

test("refuses an invalid quota or a mail mode without a sensor", async () => {
  const emptyView = {
    ...view,
    config: {
      ...config,
      mail: "off",
      sensorId: null,
    },
    sensors: [],
  };
  const calls = stub(
    () => json(emptyView),
    () => json(emptyView),
  );
  const root = await show();
  await waitFor(() => toggle(root, "Mettre en pause") !== null);
  const limit = root.querySelector<HTMLInputElement>("#intake-daily-limit");
  if (!limit) return;
  await fill(limit, "0");
  await waitFor(
    () =>
      root.textContent?.includes("Choisis un nombre entier entre 1 et 500.") ??
      false,
  );
  expect(limit.getAttribute("aria-invalid")).toBe("true");
  expect(button(root, "Enregistrer les entrées")?.disabled).toBe(true);
  await act(async () =>
    root
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
  await fill(limit, "10");
  await act(async () => button(root, "Tout")?.click());
  await waitFor(
    () =>
      root.textContent?.includes(
        "Choisis un capteur mail pour activer les mails.",
      ) ?? false,
  );
  expect(button(root, "Enregistrer les entrées")?.disabled).toBe(true);
  expect(calls.some((call) => call.method === "PUT")).toBe(false);
});

test("shows the server's error when saving intake fails", async () => {
  stub(
    () => json(view),
    () =>
      json({ code: "INVALID_REQUEST", message: "Capteur introuvable." }, 400),
  );
  const root = await show();
  await waitFor(() => toggle(root, "Mettre en pause") !== null);
  await submit(root);
  await waitFor(
    () => root.textContent?.includes("Capteur introuvable.") ?? false,
  );
  expect(root.textContent).not.toContain("Entrées enregistrées");
});

test("shows how far older mails were taken back for the chosen day", async () => {
  const resumed = {
    ...view,
    config: { ...config, mailSince: "2025-01-01" },
    backfill: { since: "2025-01-01", seen: 42, done: false },
  };
  stub(
    () => json(resumed),
    () => json(resumed),
  );
  const root = await show();
  await waitFor(
    () =>
      root.querySelector<HTMLInputElement>("#intake-mail-since")?.value ===
      "2025-01-01",
  );
  expect(root.textContent).toContain("Reprise en cours : 42 mails parcourus");
});
