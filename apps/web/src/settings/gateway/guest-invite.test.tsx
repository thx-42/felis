// @vitest-environment happy-dom
import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { People } from "../../manage/queries.ts";
import { ConnectionDetail } from "./connection-detail.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const people: People = {
  self: "h1",
  members: [
    { id: "h1", kind: "human", handle: "leo", displayName: "Léo" },
    { id: "a1", kind: "agent", handle: "ada", displayName: "Ada" },
  ],
  book: {
    roles: [],
    members: [
      { id: "h1", owner: true, agent: false },
      { id: "a1", owner: false, agent: true },
    ],
  },
  nameOf: (id) => (id === "a1" ? "Ada" : "Léo"),
};

function connection(
  overrides: Partial<GatewayConnection> = {},
): GatewayConnection {
  return {
    id: "conn-1",
    workspaceId: "ws1",
    network: "telegram",
    mode: "default",
    name: "Maison",
    accountLabel: "@maison_bot",
    agentMemberId: "a1",
    ownerMemberId: null,
    groupPolicy: "mention",
    paused: false,
    status: "connected",
    lastError: null,
    config: { botUsername: "maison_bot" },
    hasSecret: true,
    secretName: "gateway-secret",
    conversationCount: 0,
    links: [],
    guests: [{ id: "g1", externalLabel: "@Mamie" }],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function overview(canManage: boolean): GatewayOverview {
  return {
    connections: [],
    notifyConnectionId: null,
    canManage,
    selfMemberId: "h1",
    macMachines: [],
  };
}

async function show(
  conn: GatewayConnection,
  canManage: boolean,
): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ConnectionDetail
          workspaceId="ws1"
          connection={conn}
          overview={overview(canManage)}
          people={people}
          onBack={() => undefined}
          onReconnect={() => undefined}
          onPair={() => undefined}
          onDeleted={() => undefined}
        />
      </QueryClientProvider>,
    );
  });
  return container;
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

function button(root: ParentNode, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes(text),
  );
  expect(found).toBeDefined();
  return found as HTMLButtonElement;
}

test("an admin invites a guest, sees the code and revokes the guest", async () => {
  const calls: { path: string; method: string | undefined; body: unknown }[] =
    [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({
        path,
        method: init?.method,
        body:
          typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      if (
        path === "/api/workspaces/ws1/gateway/connections/conn-1/guests" &&
        init?.method === "POST"
      ) {
        return new Response(
          JSON.stringify({
            code: "G-1234567890ABCDEF12345678",
            expiresAt: Date.now() + 600_000,
            connectionId: "conn-1",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (
        path === "/api/workspaces/ws1/gateway/connections/conn-1/guests/g1" &&
        init?.method === "DELETE"
      ) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`unexpected fetch: ${init?.method} ${path}`);
    }),
  );
  const root = await show(connection(), true);
  await waitFor(() => root.textContent?.includes("@Mamie") ?? false);
  expect(root.textContent).toContain("Invité sans compte");
  expect(root.textContent).not.toContain("G-1234567890ABCDEF12345678");
  await act(async () => {
    button(root, "Inviter sans compte").click();
  });
  await waitFor(
    () => root.textContent?.includes("G-1234567890ABCDEF12345678") ?? false,
  );
  expect(calls[0]).toEqual({
    path: "/api/workspaces/ws1/gateway/connections/conn-1/guests",
    method: "POST",
    body: {},
  });
  expect(root.textContent).toContain("ni aux outils");
  expect(root.textContent).toContain("consomment les crédits");
  expect(root.textContent).toContain("10 min");
  expect(root.textContent).toContain("code personnel");
  await act(async () => {
    root
      .querySelector<HTMLButtonElement>('button[aria-label="Révoquer @Mamie"]')
      ?.click();
  });
  await waitFor(() => calls.length === 2);
  expect(calls[1]).toMatchObject({
    path: "/api/workspaces/ws1/gateway/connections/conn-1/guests/g1",
    method: "DELETE",
  });
});

test("guest invites are only offered to managers on shared Telegram connections", async () => {
  vi.stubGlobal("fetch", vi.fn());
  const personal = await show(connection({ ownerMemberId: "h1" }), true);
  expect(personal.textContent).not.toContain("Inviter sans compte");
  const member = await show(connection(), false);
  expect(member.textContent).not.toContain("Inviter sans compte");
  const discord = await show(connection({ network: "discord" }), true);
  expect(discord.textContent).not.toContain("Inviter sans compte");
  const noAgent = await show(connection({ agentMemberId: null }), true);
  expect(noAgent.textContent).not.toContain("Inviter sans compte");
});
