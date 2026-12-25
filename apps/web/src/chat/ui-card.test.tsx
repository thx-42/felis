// @vitest-environment happy-dom
import type { UiCard } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { UiCardView } from "./ui-card.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// StrictMode mounts twice: the card must survive its processor's disposal.
async function show(card: UiCard): Promise<HTMLElement> {
  const root = document.createElement("div");
  await act(async () => {
    createRoot(root).render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <UiCardView messageId="message-1" card={card} />
        </QueryClientProvider>
      </StrictMode>,
    );
  });
  return root;
}

test("falls back when A2UI rejects the components", async () => {
  const root = await show({
    kind: "ui",
    title: "Réserver",
    // Button needs a child and an action: the shared schema accepts it, A2UI does not.
    components: [{ id: "root", component: "Button" }],
    data: {},
  });
  expect(root.textContent).toContain("Réserver");
  expect(root.textContent).toContain("Cette interface n’a pas pu s’afficher");
});

test("mounts the agent's surface, even under StrictMode", async () => {
  const root = await show({
    kind: "ui",
    components: [
      { id: "root", component: "Column", children: ["hello", "go"] },
      { id: "hello", component: "Text", text: { path: "/greeting" } },
      { id: "label", component: "Text", text: "Valider" },
      {
        id: "go",
        component: "Button",
        child: "label",
        action: { event: { name: "valider" } },
      },
    ],
    data: { greeting: "Bonjour Teo" },
  });
  // The catalog's custom elements draw themselves; Chromium checks the
  // drawing (pnpm test:browser), here the surface must be mounted.
  expect(root.querySelector("a2ui-basic-column")).not.toBeNull();
  expect(root.textContent).not.toContain("Cette interface");
});
