// @vitest-environment happy-dom
import { agentAppearanceSchema, type PanelNeed } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { RoleApprovalCard } from "./role-approval-card.tsx";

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

function approval(
  mode: "first" | "all",
): Extract<PanelNeed, { kind: "approval" }> {
  const at = "2026-12-20T10:00:00.000Z";
  return {
    kind: "approval",
    runId: "r1",
    threadId: "t1",
    workspaceId: "w1",
    mine: false,
    at,
    agent: {
      memberId: "a1",
      name: "Minou",
      appearance: agentAppearanceSchema.parse({ hue: 24, pattern: "solid" }),
    },
    call: {
      id: "c1",
      runId: "r1",
      toolName: "store__save",
      summary: "envoyer le bail",
      status: "pending",
      output: null,
      exitCode: null,
      startedAt: at,
      endedAt: null,
      role: {
        mode,
        askerMemberId: "m-jules",
        deciders: ["m-lea", "m-teo"],
        voted: [],
        yes: mode === "all" ? 1 : 0,
      },
    },
  };
}

function stubFetch(calls: Call[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://localhost").pathname;
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : null;
      calls.push({ url, method: init?.method ?? "GET", body });
      if (url === "/api/workspaces/w1/sidebar") {
        return new Response(
          JSON.stringify({
            categories: [],
            rooms: [],
            members: [
              {
                id: "m-jules",
                kind: "human",
                handle: "jules",
                displayName: "Jules Badou",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "/api/tool-calls/c1/decision") {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
}

async function show(mode: "first" | "all"): Promise<{
  root: HTMLElement;
  calls: Call[];
}> {
  const calls: Call[] = [];
  stubFetch(calls);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <QueryClientProvider client={client}>
        <RoleApprovalCard need={approval(mode)} />
      </QueryClientProvider>,
    );
  });
  return { root, calls };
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

function button(root: HTMLElement, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find(
    (one) => one.textContent === label,
  );
  expect(found).toBeDefined();
  if (found === undefined) throw new Error(`missing button ${label}`);
  return found as HTMLButtonElement;
}

test("a first answer decides: the card names the asker and sends allow", async () => {
  const { root, calls } = await show("first");
  await waitFor(
    () =>
      root.textContent?.includes(
        "Jules me demande ceci : envoyer le bail. Je le fais ?",
      ) ?? false,
  );
  expect(root.textContent).toContain(
    "La première réponse compte ; les autres verront qui a décidé.",
  );
  expect(root.querySelector("a")).toBeNull();
  await act(async () => {
    button(root, "Oui, vas-y").click();
  });
  await waitFor(() =>
    calls.some((call) => call.url === "/api/tool-calls/c1/decision"),
  );
  expect(calls).toContainEqual({
    url: "/api/tool-calls/c1/decision",
    method: "POST",
    body: { decision: "allow" },
  });
});

test("when all must agree, the card counts yes and notes one's answer", async () => {
  const { root, calls } = await show("all");
  await waitFor(
    () =>
      root.textContent?.includes(
        "Tout le monde doit être d’accord : 1 sur 2 ont accepté. Un seul refus suffit.",
      ) ?? false,
  );
  await act(async () => {
    button(root, "Oui, vas-y").click();
  });
  await waitFor(
    () => root.textContent?.includes("Ta réponse est notée.") ?? false,
  );
  expect(root.querySelector("button")).toBeNull();
  expect(calls).toContainEqual({
    url: "/api/tool-calls/c1/decision",
    method: "POST",
    body: { decision: "allow" },
  });
});
