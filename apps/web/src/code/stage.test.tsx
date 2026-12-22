// @vitest-environment happy-dom
import type { Project, ProjectSession } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { Stage } from "./stage.tsx";
import { defaultTab } from "./stage-tab.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

const session = {
  id: "s1",
  projectId: "p1",
  title: "Créneaux",
  branch: "session/creneaux-s1",
  path: "/workspace/.felis/sessions/s1",
  state: "closed",
  activity: "idle",
} as ProjectSession;
const project = { id: "p1", name: "kumo-web", state: "stopped" } as Project;

function buttons(phone: boolean, shown: ProjectSession | undefined): string[] {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  act(() => {
    createRoot(root).render(
      <QueryClientProvider client={new QueryClient()}>
        <Stage
          workspaceId="w1"
          project={project}
          session={shown}
          phone={phone}
        />
      </QueryClientProvider>,
    );
  });
  return [...root.querySelectorAll("button[aria-pressed]")].map(
    (b) => b.textContent || (b.getAttribute("aria-label") ?? ""),
  );
}

test("a desktop has the page, the changes and the tools; a phone only the first two", () => {
  expect(buttons(false, session)).toEqual([
    "Aperçu",
    "Changements",
    "Fichiers",
    "Terminal",
    "Plein écran",
  ]);
  expect(buttons(true, session)).toEqual(["Aperçu", "Changements"]);
});

test("the project's own conversation has nothing to review", () => {
  expect(buttons(true, undefined)).toEqual(["Aperçu"]);
});

test("the page shows while the agent works on it, the changes when there is something to read", () => {
  const open = { ...session, state: "active", branch: null } as const;
  expect(defaultTab(undefined)).toBe("preview");
  expect(defaultTab({ ...open, activity: "working" })).toBe("preview");
  expect(defaultTab({ ...open, activity: "waiting" })).toBe("changes");
  // The page is the project's folder: a branch's work does not show there.
  expect(
    defaultTab({ ...open, branch: "session/a", activity: "working" }),
  ).toBe("changes");
});
