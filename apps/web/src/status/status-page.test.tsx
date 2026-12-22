// @vitest-environment happy-dom
import {
  type AgentSummary,
  agentAppearanceSchema,
  type HealthItem,
  type HealthReport,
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
import { StatusAlert } from "./status-alert.tsx";
import { StatusBanner } from "./status-banner.tsx";
import { StatusPage } from "./status-page.tsx";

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

const personal: AgentSummary = {
  id: "a1",
  workspaceId: "ws1",
  handle: "ada",
  name: "Ada",
  title: "",
  description: "",
  appearance: agentAppearanceSchema.parse({ hue: 40, pattern: "solid" }),
  provider: "claude",
  model: "sonnet",
  busy: false,
  personal: true,
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(report: HealthReport) {
  const fetchMock = vi.fn(async (path: string) => {
    if (path === "/api/workspaces/ws1/health") return json(report);
    if (path === "/api/agents") return json({ agents: [personal] });
    throw new Error(`unexpected fetch: ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function show(
  node: ReactNode,
  path = "/w/ws1/status",
): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: createRootRoute({
      component: () => (
        <QueryClientProvider client={client}>{node}</QueryClientProvider>
      ),
    }),
  });
  await router.load();
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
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

const okItem: HealthItem = {
  id: "instance:server",
  group: "instance",
  kind: "server",
  name: "felis",
  status: "ok",
  code: null,
  since: null,
  facts: [],
  recent: [],
};

test("the page shows the identity above the problem for a broken item", async () => {
  const broken: HealthItem = {
    id: "gateway:wa",
    group: "gateway",
    kind: "whatsapp",
    name: "WhatsApp · Maison",
    status: "err",
    code: "GATEWAY_ERROR",
    since: Date.now() - 120_000,
    facts: [
      { key: "network", value: "whatsapp" },
      { key: "account", value: "••••••45" },
      { key: "agent", value: "Ada" },
      { key: "linked", value: "2" },
    ],
    recent: [{ at: Date.now() - 60_000, code: "GATEWAY_SEND_FAILED" }],
  };
  stubFetch({ checkedAt: Date.now(), items: [broken, okItem] });
  const root = await show(<StatusPage workspaceId="ws1" />);
  await waitFor(() => root.textContent?.includes("WhatsApp · Maison") ?? false);
  const row = [...root.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes("WhatsApp · Maison"),
  );
  await act(async () => row?.click());
  await waitFor(() => root.textContent?.includes("Le problème") ?? false);
  const text = root.textContent ?? "";
  const identity = text.indexOf("Messagerie");
  const problem = text.indexOf("Le problème");
  expect(identity).toBeGreaterThanOrEqual(0);
  expect(problem).toBeGreaterThan(identity);
  expect(text).toContain("Compte");
  expect(text).toContain("Qui répond");
  expect(text).toContain("Personnes reliées");
  expect(text).toContain("2 personnes");
  expect(text).toContain("La messagerie a refusé la connexion");
  expect(text).toContain("Des réponses n’ont pas pu partir.");
});

test("the rail alert is absent when everything works", async () => {
  const fetchMock = stubFetch({ checkedAt: Date.now(), items: [okItem] });
  const root = await show(<StatusAlert workspaceId="ws1" />);
  await waitFor(
    () =>
      fetchMock.mock.calls.some(
        ([path]) => path === "/api/workspaces/ws1/health",
      ) &&
      fetchMock.mock.calls.some(([path]) => path === "/api/agents") &&
      root.querySelector("button") === null,
  );
  await act(async () => undefined);
  expect(root.querySelector("button.status-alert")).toBeNull();
  expect(root.textContent).toBe("");
});

test("the rail alert turns amber when there are only warnings", async () => {
  const warning: HealthItem = {
    id: "provider:p1",
    group: "providers",
    kind: "provider",
    name: "Claude",
    status: "warn",
    code: "PROVIDER_RUN_FAILED",
    since: Date.now() - 120_000,
    facts: [],
    recent: [],
  };
  stubFetch({ checkedAt: Date.now(), items: [warning, okItem] });
  const root = await show(<StatusAlert workspaceId="ws1" />);
  await waitFor(() => root.querySelector("button.status-alert") !== null);
  const alert = root.querySelector<HTMLButtonElement>("button.status-alert");
  expect(alert?.classList.contains("warn")).toBe(true);
  expect(alert?.getAttribute("data-tone")).toBe("warn");
  expect(alert?.getAttribute("aria-label")).toBe("1 chose à surveiller");
  expect(alert?.textContent).toContain("1");
  await act(async () => alert?.click());
  expect(root.textContent).toContain("Claude");
  expect(root.textContent).toContain("Le dernier essai a échoué.");
  expect(root.textContent).toContain("Voir l’état de tout");
  expect(root.textContent).toContain("Demander à Ada");
});

test("the phone banner leads to the status page when something is broken", async () => {
  const broken: HealthItem = {
    id: "gateway:g1",
    group: "gateway",
    kind: "whatsapp",
    name: "WhatsApp",
    status: "err",
    code: "GATEWAY_ERROR",
    since: Date.now() - 60_000,
    facts: [],
    recent: [],
  };
  stubFetch({ checkedAt: Date.now(), items: [broken, okItem] });
  const root = await show(<StatusBanner workspaceId="ws1" />, "/w/ws1");
  await waitFor(() => root.querySelector("a.status-banner") !== null);
  const banner = root.querySelector<HTMLAnchorElement>("a.status-banner");
  expect(banner?.getAttribute("data-tone")).toBe("err");
  expect(banner?.classList.contains("warn")).toBe(false);
  expect(banner?.textContent).toContain("1 chose ne marche plus");
  expect(banner?.getAttribute("href")).toBe("/w/ws1/status");
  const onPage = await show(<StatusBanner workspaceId="ws1" />);
  await act(async () => undefined);
  expect(onPage.querySelector("a.status-banner")).toBeNull();
});

test("a member without access is told so, not that loading failed", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/agents"
        ? json({ agents: [personal] })
        : new Response(JSON.stringify({ code: "FORBIDDEN", message: "Non" }), {
            status: 403,
            headers: { "content-type": "application/json" },
          }),
    ),
  );
  const root = await show(<StatusPage workspaceId="ws1" />);
  await waitFor(() => root.querySelector('[role="alert"]') !== null);
  expect(root.querySelector('[role="alert"]')?.textContent).toContain(
    "seuls les administrateurs y ont accès",
  );
  expect(root.querySelector("button")).toBeNull();
});
