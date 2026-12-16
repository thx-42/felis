// @vitest-environment happy-dom
import type { WorkspaceCard } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WorkspaceCardView } from "./workspace-card.tsx";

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

test("says no workspace was made after a decline", () => {
  const html = render(
    <WorkspaceCardView
      card={{ ...card, outcome: { kind: "declined" } }}
      messageId="m1"
    />,
  );
  expect(html).toContain("Pas de workspace pour l’instant");
});
