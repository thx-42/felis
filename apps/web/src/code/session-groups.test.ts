import type { Project, ProjectSession } from "@felis/shared";
import { expect, test } from "vitest";
import { groupSessions, resumeCards } from "./session-groups.ts";

const project = (id: string) => ({ id, name: id }) as Project;
const session = (
  id: string,
  activity: ProjectSession["activity"],
  createdAt: string,
  state: ProjectSession["state"] = "active",
) => ({ id, activity, createdAt, state }) as ProjectSession;

const all = [
  {
    project: project("kumo-web"),
    sessions: [
      session("menu", "idle", "2026-12-20"),
      session("prices", "waiting", "2026-12-18"),
      session("old", "idle", "2026-12-01", "merged"),
    ],
  },
  {
    project: project("api"),
    sessions: [
      session("dates", "working", "2026-12-10"),
      session("tests", "idle", "2026-12-21"),
    ],
  },
];

test("what waits comes first, and is not listed twice; the finished ones are apart", () => {
  const { waiting, groups } = groupSessions(all);
  expect(waiting.map((entry) => entry.session.id)).toEqual(["prices"]);
  expect(groups.map(({ active }) => active.map(({ id }) => id))).toEqual([
    ["menu"],
    ["dates", "tests"],
  ]);
  expect(groups[0]?.ended.map(({ id }) => id)).toEqual(["old"]);
});

test("three to pick up again: waiting, at work, then the newest, never a finished one", () => {
  expect(resumeCards(all).map((entry) => entry.session.id)).toEqual([
    "prices",
    "dates",
    "tests",
  ]);
});
