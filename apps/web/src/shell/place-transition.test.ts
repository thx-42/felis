import { expect, test } from "vitest";
import { changesPlace } from "./place-transition.ts";

const mine = { threadIds: new Set(["dm1", "dm2"]), spaceId: "own" };
const changes = (from: string | undefined, to: string) =>
  changesPlace(from, to, mine);

test("only another workspace, or the private messages, is another place", () => {
  expect(changes("/w/a/t/1", "/w/b/t/2")).toBe(true);
  expect(changes("/w/a/tasks", "/messages")).toBe(true);
  expect(changes("/agents", "/w/a")).toBe(true);

  expect(changes("/w/a/t/1", "/w/a/t/2")).toBe(false);
  expect(changes("/w/a/t/1", "/w/a/tasks")).toBe(false);
  expect(changes("/messages", "/agents")).toBe(false);
  expect(changes("/w/a/t/1", "/settings?section=mcp")).toBe(false);
  expect(changes(undefined, "/w/a")).toBe(false);
});

test("a private conversation and one's own space are with the messages", () => {
  expect(changes("/w/a/t/1", "/w/a/t/dm1")).toBe(true);
  expect(changes("/w/own/library", "/w/a")).toBe(true);

  expect(changes("/agents", "/w/a/t/dm1")).toBe(false);
  expect(changes("/w/a/t/dm1", "/w/b/t/dm2")).toBe(false);
  expect(changes("/messages", "/w/own/library")).toBe(false);
});
