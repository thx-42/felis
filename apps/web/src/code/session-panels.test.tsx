// @vitest-environment happy-dom
import type { ProjectSession } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { SessionPanels } from "./session-panels.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

const session: ProjectSession = {
  id: "s1",
  projectId: "p1",
  threadId: "t1",
  agentMemberId: "m1",
  title: "Créneaux",
  branch: "session/creneaux-s1",
  baseBranch: "main",
  path: "/workspace/.felis/sessions/s1",
  state: "closed",
  responder: { kind: "agent" },
  mode: "edits",
  activity: "idle",
  cardId: null,
  createdAt: "2026-12-08T10:00:00.000Z",
};

function tabs(withSession = true): string[] {
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    createRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionPanels
          workspaceId="w1"
          projectId="p1"
          session={withSession ? session : undefined}
          running={false}
          onElement={() => undefined}
        />
      </QueryClientProvider>,
    );
  });
  return [...root.querySelectorAll(".m-sgm button")].map(
    (b) => b.textContent ?? "",
  );
}

test("the side panel offers the changes, the page, files, VS Code, the terminal and Git", () => {
  expect(tabs()).toEqual([
    "Changements",
    "Aperçu",
    "Fichiers",
    "VS Code",
    "Terminal",
    "Git",
  ]);
});

test("the project's own conversation has nothing to review: no changes or Git tab", () => {
  expect(tabs(false)).toEqual(["Aperçu", "Fichiers", "VS Code", "Terminal"]);
});
