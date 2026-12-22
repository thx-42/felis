import type { Project, ProjectSession } from "@felis/shared";
import { expect, test } from "vitest";
import { targetOf } from "./target.ts";

const projects = [{ id: "p1", name: "kumo-web" }] as Project[];
const sessions = [{ id: "s1", projectId: "p1" }] as ProjectSession[];
const viewOf = (...args: Parameters<typeof targetOf>) =>
  targetOf(...args)?.view;

test("the code space opens on a blank request, for the project asked for if any", () => {
  expect(viewOf({}, undefined, undefined)).toBe("home");
  expect(viewOf({ view: "projects" }, projects, undefined)).toBe("projects");
  expect(
    targetOf({ project: "p1", view: "new", card: "c1" }, projects, sessions),
  ).toMatchObject({ view: "home", project: { id: "p1" }, cardId: "c1" });
});

test("a session waits for its list rather than flash its project's page", () => {
  const asked = { project: "p1", session: "s1" };
  expect(targetOf(asked, undefined, undefined)).toBeUndefined();
  expect(targetOf(asked, projects, undefined)).toBeUndefined();
  expect(viewOf(asked, projects, sessions)).toBe("session");
});

test("what no longer exists leads to the nearest page", () => {
  expect(viewOf({ project: "p1", session: "gone" }, projects, sessions)).toBe(
    "overview",
  );
  expect(viewOf({ project: "gone" }, projects, undefined)).toBe("home");
});
