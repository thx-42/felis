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
  network: GatewayConnection["network"],
  config: GatewayConnection["config"],
): GatewayConnection {
  return {
    id: "conn-1",
    workspaceId: "ws1",
    network,
    mode: "default",
    name: "Maison",
    accountLabel: "compte",
    agentMemberId: "a1",
    ownerMemberId: null,
    groupPolicy: "mention",
    paused: false,
    status: "connected",
    lastError: null,
    config,
    hasSecret: true,
    secretName: "gateway-secret",
    conversationCount: 0,
    links: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  };
}

async function show(conn: GatewayConnection): Promise<HTMLElement> {
  const overview: GatewayOverview = {
    connections: [conn],
    notifyConnectionId: null,
    canManage: true,
    selfMemberId: "h1",
    macMachines: [],
  };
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
          overview={overview}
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

function switchOf(root: ParentNode, label: string) {
  return root.querySelector<HTMLButtonElement>(
    `button[role="switch"][aria-label="${label}"]`,
  );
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

function stubPatch(patches: { config?: GatewayConnection["config"] }[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        config?: GatewayConnection["config"];
      };
      patches.push(body);
      const updated = connection("telegram", body.config ?? {});
      return new Response(JSON.stringify(updated), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

test("tool notices switch keeps the rest of the connection config", async () => {
  const patches: { config?: GatewayConnection["config"] }[] = [];
  stubPatch(patches);
  const root = await show(
    connection("telegram", { botUsername: "felis_bot", streaming: true }),
  );
  const label = "Messages pendant l’utilisation des outils";
  await waitFor(() => switchOf(root, label) !== null);
  expect(switchOf(root, label)?.getAttribute("aria-checked")).toBe("true");
  expect(
    switchOf(root, "Écrire la réponse en direct")?.getAttribute("aria-checked"),
  ).toBe("true");
  await act(async () => {
    switchOf(root, label)?.click();
  });
  await waitFor(() => patches.length === 1);
  expect(patches[0]).toEqual({
    config: {
      botUsername: "felis_bot",
      streaming: true,
      toolNotices: false,
    },
  });
});

test("streaming switch is Telegram only and keeps the rest of the config", async () => {
  const patches: { config?: GatewayConnection["config"] }[] = [];
  stubPatch(patches);
  const telegram = await show(
    connection("telegram", { botUsername: "felis_bot", toolNotices: false }),
  );
  const label = "Écrire la réponse en direct";
  await waitFor(() => switchOf(telegram, label) !== null);
  expect(switchOf(telegram, label)?.getAttribute("aria-checked")).toBe("false");
  await act(async () => {
    switchOf(telegram, label)?.click();
  });
  await waitFor(() => patches.length === 1);
  expect(patches[0]).toEqual({
    config: {
      botUsername: "felis_bot",
      toolNotices: false,
      streaming: true,
    },
  });
  const whatsapp = await show(connection("whatsapp", {}));
  await waitFor(
    () =>
      switchOf(whatsapp, "Messages pendant l’utilisation des outils") !== null,
  );
  expect(switchOf(whatsapp, label)).toBeNull();
});

test("startup and shutdown messages can be toggled independently outside Telegram", async () => {
  const patches: { config?: GatewayConnection["config"] }[] = [];
  stubPatch(patches);
  const root = await show(connection("discord", { announceStop: true }));
  const start = "Message au démarrage";
  await waitFor(() => switchOf(root, start) !== null);
  expect(switchOf(root, start)?.getAttribute("aria-checked")).toBe("false");
  expect(
    switchOf(root, "Message à l’arrêt")?.getAttribute("aria-checked"),
  ).toBe("true");
  await act(async () => {
    switchOf(root, start)?.click();
  });
  await waitFor(() => patches.length === 1);
  expect(patches[0]?.config).toEqual({
    announceStart: true,
    announceStop: true,
  });
});
