// @vitest-environment happy-dom
import type { WorkspaceCard } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WorkspaceCardView } from "./workspace-card.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      {node}
    </QueryClientProvider>,
  );
}

const card: WorkspaceCard = { kind: "workspace", name: "Maison" };

test("offers to create a workspace or wait", () => {
  const html = render(<WorkspaceCardView card={card} messageId="m1" />);
  expect(html).toContain("Créer un workspace ?");
  expect(html).toContain("Créer un workspace");
  expect(html).toContain("Pas maintenant");
});

test("opens on the agents view, with a tab for each view", () => {
  const html = render(<WorkspaceCardView card={card} messageId="m1" />);
  expect(html).toContain("Des agents, chacun son métier");
  for (const tab of ["Agents", "Salons", "Tâches", "Équipe"])
    expect(html).toContain(`</svg>${tab}</button>`);
});

test("a tab shows its view, with the reader in the example room", () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(["me"], {
    user: {
      id: "u1",
      handle: "teo",
      displayName: "Teo",
      description: null,
      avatarUrl: null,
      bannerUrl: null,
      appearance: null,
    },
    workspaces: [],
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <WorkspaceCardView card={card} messageId="m1" />
      </QueryClientProvider>,
    ),
  );
  const tab = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (button) => button.textContent === name,
    );
  act(() => tab("Tâches")?.click());
  expect(tab("Tâches")?.getAttribute("aria-selected")).toBe("true");
  expect(host.textContent).toContain("Devis pour l’Atelier Mira");
  act(() => tab("Salons")?.click());
  expect(host.textContent).toContain("Teo");
  expect(host.textContent).toContain("Mémoire ajoutée : Le site est lancé");
  act(() => root.unmount());
  host.remove();
});

test("says no workspace was made after a decline", () => {
  const html = render(
    <WorkspaceCardView
      card={{ ...card, outcome: { kind: "declined" } }}
      messageId="m1"
    />,
  );
  expect(html).toContain("Pas de workspace pour l’instant");
});
