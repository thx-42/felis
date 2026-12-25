import type { ProjectSession, SessionChange } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SessionRow } from "./session-inbox.tsx";

const session: ProjectSession = {
  id: "s1",
  projectId: "p1",
  threadId: "t1",
  agentMemberId: "m1",
  title: "Page des tarifs",
  branch: "session/tarifs-s1",
  baseBranch: "main",
  path: "/workspace/.felis/sessions/s1",
  state: "active",
  responder: { kind: "agent" },
  mode: "edits",
  activity: "idle",
  cardId: null,
  createdAt: "2026-12-08T10:00:00.000Z",
};

function change(overrides: Partial<SessionChange> = {}): SessionChange {
  return {
    sessionId: "s1",
    added: 122,
    removed: 31,
    files: 4,
    measured: true,
    pullRequest: 41,
    durationMs: 61_000,
    cost: null,
    ...overrides,
  };
}

test("renders a conversation with its added and removed lines and its pull request", () => {
  const html = renderToStaticMarkup(
    <SessionRow
      session={session}
      active={false}
      member={undefined}
      change={change()}
      onOpen={() => undefined}
    />,
  );
  expect(html).toContain("+122");
  expect(html).toContain("−31");
  expect(html).toContain("Pull request 41");
});

test("shows the merged state and hides lines that were not measured", () => {
  const html = renderToStaticMarkup(
    <SessionRow
      session={{ ...session, state: "merged" }}
      active={false}
      member={undefined}
      change={change({ measured: false, pullRequest: null })}
      onOpen={() => undefined}
    />,
  );
  expect(html).toContain("Fusionnée");
  expect(html).not.toContain("+122");
  expect(html).not.toContain("−31");
});
