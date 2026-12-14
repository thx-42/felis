import { expect, test } from "vitest";
import { changesPlace } from "./place-transition.ts";

test("only another workspace, or the private messages, is another place", () => {
  expect(changesPlace("/w/a/t/1", "/w/b/t/2")).toBe(true);
  expect(changesPlace("/w/a/tasks", "/messages")).toBe(true);
  expect(changesPlace("/agents", "/w/a")).toBe(true);

  expect(changesPlace("/w/a/t/1", "/w/a/t/2")).toBe(false);
  expect(changesPlace("/w/a/t/1", "/w/a/tasks")).toBe(false);
  expect(changesPlace("/messages", "/agents")).toBe(false);
  expect(changesPlace("/w/a/t/1", "/settings?section=mcp")).toBe(false);
  expect(changesPlace(undefined, "/w/a")).toBe(false);
});
