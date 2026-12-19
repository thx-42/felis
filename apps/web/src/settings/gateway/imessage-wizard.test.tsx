// @vitest-environment happy-dom
import type { GatewayOverview } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { People } from "../../manage/queries.ts";
import { GatewayPage } from "./gateway-page.tsx";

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
    { id: "a1", kind: "agent", handle: "ada", displayName: "Ada" },
  ],
  book: {
    roles: [],
    members: [
      { id: "h1", owner: true, agent: false },
      { id: "a1", owner: false, agent: true },
    ],
  },
  nameOf: (id) => (id === "a1" ? "Ada" : id === "h1" ? "Léo" : ""),
};

const overview: GatewayOverview = {
  connections: [],
  notifyConnectionId: null,
  canManage: true,
  selfMemberId: "h1",
  macMachines: [],
};

async function show(): Promise<HTMLElement> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(overview), { status: 200 })),
  );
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
        <GatewayPage
          workspaceId="ws1"
          people={people}
          onBack={() => undefined}
        />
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

function button(root: ParentNode, text: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes(text),
  );
  expect(found).toBeDefined();
  return found as HTMLButtonElement;
}

test("the iMessage wizard offers the Mac and Photon methods", async () => {
  const root = await show();
  await waitFor(
    () => root.textContent?.includes("Ajouter une connexion") ?? false,
  );
  const imessageCard = [...root.querySelectorAll("button")].find(
    (entry) =>
      entry.getAttribute("aria-label") === null &&
      entry.textContent?.includes("iMessage"),
  );
  expect(imessageCard).toBeDefined();
  await act(async () => {
    imessageCard?.click();
  });
  await waitFor(
    () => root.textContent?.includes("Nouvelle connexion") ?? false,
  );
  expect(root.textContent).toContain("Avec ton Mac");
  expect(root.textContent).toContain("Avec Photon");
  await act(async () => {
    button(root, "Avec Photon").click();
  });
  const nameInput = root.querySelector<HTMLInputElement>(
    "#gateway-wizard-name",
  );
  expect(nameInput).not.toBeNull();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(nameInput, "Perso");
    nameInput?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    button(root, "Continuer").click();
  });
  await waitFor(
    () => root.textContent?.includes("Identifiant du projet") ?? false,
  );
  expect(root.textContent).toContain("Secret du projet");
  expect(root.textContent).toContain("Service hébergé");
  await act(async () => {
    button(root, "Retour").click();
  });
  await act(async () => {
    button(root, "Avec ton Mac").click();
  });
  await act(async () => {
    button(root, "Continuer").click();
  });
  expect(root.textContent).toContain("Choisis le Mac");
});
