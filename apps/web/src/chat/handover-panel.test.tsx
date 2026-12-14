// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { HandoverPanel } from "./handover-panel.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The panel reads the router for `screen` and the query client for the computer.
async function show(node: ReactNode): Promise<HTMLElement> {
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          {node}
        </QueryClientProvider>
      ),
    }),
  });
  await router.load();
  const root = document.createElement("div");
  await act(async () => {
    createRoot(root).render(<RouterProvider router={router} />);
  });
  return root;
}

const card = {
  kind: "handover" as const,
  reason: "Connecte-toi au site de la banque.",
  url: "https://banque.example/entrer",
  title: "Banque Exemple – Connexion",
};

async function click(root: HTMLElement, label: string): Promise<void> {
  const button = [...root.querySelectorAll("button")].find(
    (entry) => entry.textContent === label,
  );
  expect(button).toBeDefined();
  await act(async () => {
    button?.click();
  });
}

test("shows who hands over and the page left open, by its title", async () => {
  const root = await show(
    <HandoverPanel
      card={card}
      agentId="agent-1"
      agentName="Moka"
      onAnswer={async () => undefined}
    />,
  );
  expect(root.textContent).toContain("Moka te passe la main");
  // The reason is the message's own text, above the card.
  expect(root.textContent).not.toContain("Connecte-toi au site de la banque.");
  expect(root.textContent).toContain(
    "Page ouverte : Banque Exemple – Connexion",
  );
  expect(root.textContent).not.toContain("https://");
  expect(root.textContent).toContain("Prendre la main");
  // The page lives in the agent's computer: it is text, not a link.
  expect(root.querySelector("a")).toBeNull();
});

test("says it is done, which answers the waiting agent", async () => {
  const answers: string[] = [];
  const root = await show(
    <HandoverPanel
      card={{ kind: "handover", reason: card.reason, url: card.url }}
      agentId={undefined}
      agentName="Moka"
      onAnswer={async (text) => {
        answers.push(text);
      }}
    />,
  );
  // Without a title, the site stands for the page.
  expect(root.textContent).toContain("Page ouverte : banque.example");
  await click(root, "C’est fait");
  expect(answers).toEqual(["done"]);
  // No computer to take: only the two answers remain.
  expect(root.textContent).not.toContain("Prendre la main");
});
