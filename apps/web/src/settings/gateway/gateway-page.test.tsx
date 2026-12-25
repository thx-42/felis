// @vitest-environment happy-dom
import type { GatewayConnection, GatewayOverview } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { People } from "../../manage/queries.ts";
import { GatewayPage } from "./gateway-page.tsx";
import { connectionLabel } from "./helpers.ts";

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

const people: People = {
  self: "h1",
  members: [
    { id: "h1", kind: "human", handle: "leo", displayName: "Léo" },
    { id: "h2", kind: "human", handle: "camille", displayName: "Camille" },
    { id: "a1", kind: "agent", handle: "ada", displayName: "Ada" },
  ],
  book: {
    roles: [],
    members: [
      { id: "h1", owner: true, agent: false },
      { id: "h2", owner: false, agent: false },
      { id: "a1", owner: false, agent: true },
    ],
  },
  nameOf: (id) =>
    id === "h2" ? "Camille" : id === "a1" ? "Ada" : id === "h1" ? "Léo" : "",
};

function connection(
  overrides: Partial<GatewayConnection> &
    Pick<GatewayConnection, "id" | "network" | "name">,
): GatewayConnection {
  return {
    workspaceId: "ws1",
    mode: "default",
    accountLabel: "",
    agentMemberId: "a1",
    ownerMemberId: null,
    groupPolicy: "mention",
    paused: false,
    status: "connected",
    lastError: null,
    config: {},
    hasSecret: true,
    secretName: "gateway-secret",
    conversationCount: 0,
    links: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

const adminOverview: GatewayOverview = {
  connections: [
    connection({
      id: "tg1",
      network: "telegram",
      name: "Maison",
      accountLabel: "@maison_bot",
      conversationCount: 4,
    }),
    connection({
      id: "tg2",
      network: "telegram",
      name: "Dev",
      accountLabel: "@dev_bot",
      conversationCount: 2,
    }),
    connection({
      id: "wa1",
      network: "whatsapp",
      name: "Numéro",
      status: "error",
      lastError: "Téléphone déconnecté",
    }),
  ],
  notifyConnectionId: null,
  canManage: true,
  selfMemberId: "h1",
  macMachines: [],
};

const memberOverview: GatewayOverview = {
  connections: [
    connection({
      id: "tg1",
      network: "telegram",
      name: "Maison",
      accountLabel: "@maison_bot",
    }),
    connection({
      id: "wa2",
      network: "whatsapp",
      mode: "agent",
      name: "Mon agent",
      ownerMemberId: "h2",
      status: "beta_pending",
    }),
  ],
  notifyConnectionId: null,
  canManage: false,
  selfMemberId: "h2",
  macMachines: [],
};

function stubOverview(overview: GatewayOverview): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path === "/api/workspaces/ws1/gateway") {
        return new Response(JSON.stringify(overview), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`unexpected fetch: ${path}`);
    }),
  );
}

async function show(node: ReactNode): Promise<HTMLElement> {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = document.createElement("div");
  document.body.append(root);
  await act(async () => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <QueryClientProvider client={client}>{node}</QueryClientProvider>,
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

function button(root: ParentNode, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes(text),
  );
  expect(found).toBeDefined();
  return found as HTMLButtonElement;
}

test("connectionLabel names the network, and the connection when several share one", () => {
  const maison = connection({
    id: "tg1",
    network: "telegram",
    name: "Maison",
  });
  const dev = connection({ id: "tg2", network: "telegram", name: "Dev" });
  expect(connectionLabel(maison, [maison])).toBe("Telegram");
  expect(connectionLabel(maison, [maison, dev])).toBe("Telegram, Maison");
  expect(connectionLabel(dev, [maison, dev])).toBe("Telegram, Dev");
});

test("an admin sees every connection, opens one, and may add any network", async () => {
  stubOverview(adminOverview);
  const root = await show(
    <GatewayPage workspaceId="ws1" people={people} onBack={() => undefined} />,
  );
  await waitFor(
    () => root.textContent?.includes("Ajouter une connexion") ?? false,
  );
  expect(root.textContent).not.toContain("Maison");
  expect(root.textContent).toContain("Ada");
  expect(root.textContent).not.toContain("Dev");
  expect(root.textContent).toContain("2 connectées");
  expect(root.textContent).toContain("4 conversations");
  expect(root.textContent).toContain("Téléphone déconnecté");
  expect(root.textContent).toContain("Reconnecter");
  for (const name of [
    "Telegram",
    "Discord",
    "WhatsApp",
    "iMessage",
    "Matrix",
    "Slack",
  ]) {
    expect(root.textContent).toContain(name);
  }
  expect(root.textContent).toContain("Un bot sur un serveur");
  await act(async () => {
    root
      .querySelector<HTMLButtonElement>(
        'button[aria-label="Telegram, Ada, @maison_bot"]',
      )
      ?.click();
  });
  await waitFor(() => root.textContent?.includes("Qui répond") ?? false);
  expect(root.textContent).toContain("Dans les groupes");
  expect(root.textContent).toContain("Quand on le mentionne");
  expect(root.textContent).toContain("Qui peut lui parler");
  expect(root.textContent).toContain("Commandes");
});

test("a member sees the WhatsApp Agent beta card and no admin add grid", async () => {
  stubOverview(memberOverview);
  const root = await show(
    <GatewayPage workspaceId="ws1" people={people} onBack={() => undefined} />,
  );
  await waitFor(
    () => root.textContent?.includes("Un agent dans ton WhatsApp") ?? false,
  );
  expect(root.textContent).toContain("Relier");
  expect(root.textContent).toContain("Pas encore relié");
  expect(root.textContent).toContain("Ada");
  expect(root.textContent).not.toContain("Ajouter une connexion");
  await act(async () => {
    [...root.querySelectorAll("button")]
      .find((one) => one.textContent?.includes("Un agent dans ton WhatsApp"))
      ?.click();
  });
  await waitFor(
    () => root.textContent?.includes("Nouvelle connexion") ?? false,
  );
  expect(root.textContent).toContain("WhatsApp teste les agents");
  expect(root.textContent).not.toContain("WhatsApp Business Cloud");
});

test("the WhatsApp wizard switches between phone, agent, QR and Cloud", async () => {
  stubOverview(adminOverview);
  const root = await show(
    <GatewayPage workspaceId="ws1" people={people} onBack={() => undefined} />,
  );
  await waitFor(
    () => root.textContent?.includes("Ajouter une connexion") ?? false,
  );
  const whatsappCard = [...root.querySelectorAll("button")].find(
    (entry) =>
      entry.getAttribute("aria-label") === null &&
      entry.textContent?.includes("WhatsApp"),
  );
  expect(whatsappCard).toBeDefined();
  await act(async () => {
    whatsappCard?.click();
  });
  await waitFor(
    () => root.textContent?.includes("Nouvelle connexion") ?? false,
  );
  expect(root.querySelector('input[type="tel"]')).not.toBeNull();
  await act(async () => {
    button(root, "Agent WhatsApp · bêta").click();
  });
  expect(root.textContent).toContain("WhatsApp teste les agents");
  expect(root.textContent).toContain("Seulement toi lui parles");
  await act(async () => {
    button(root, "QR code").click();
  });
  expect(root.textContent).toContain("Tu scannes un QR code");
  await act(async () => {
    button(root, "WhatsApp Business").click();
  });
  expect(root.textContent).toContain("Officiel, via un compte Meta");
  await act(async () => {
    button(root, "Avec le numéro").click();
  });
  expect(root.querySelector('input[type="tel"]')).not.toBeNull();
});
