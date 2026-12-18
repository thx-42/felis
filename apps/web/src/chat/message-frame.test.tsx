// @vitest-environment happy-dom
import type { SidebarMember } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { MentionsProvider } from "./mentions.tsx";
import { MessageFrame } from "./message-frame.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const teo: SidebarMember = {
  id: "h1",
  kind: "human",
  handle: "teo",
  displayName: "Teo",
  avatarUrl: "/teo.png",
};

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function show(): HTMLElement {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    createRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <MentionsProvider value={{ members: [teo], workspaceId: "w1" }}>
          <MessageFrame member={teo} continued={false}>
            Bonjour
          </MessageFrame>
        </MentionsProvider>
      </QueryClientProvider>,
    );
  });
  return root;
}

test.each([
  ["the photo", "Voir le profil de Teo"],
  ["the name", "Teo"],
])("clicking %s of a message's author opens their profile", (_, name) => {
  const root = show();
  expect(root.querySelector("dialog")).toBeNull();
  const target = [...root.querySelectorAll("button")].find(
    (button) =>
      (button.getAttribute("aria-label") ?? button.textContent) === name,
  );
  act(() => target?.click());
  expect(root.querySelector("dialog")?.textContent).toContain("@teo");
});
