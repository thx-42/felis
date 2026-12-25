import { expect, test } from "vitest";
import { commandHeld, shortcutLabel } from "./shortcut.ts";
import { newTabHref, tabPlace } from "./tab-place.ts";

test("a tab's address tells what it shows", () => {
  expect(tabPlace("/w/ws%201/t/th-2")).toEqual({
    type: "thread",
    workspaceId: "ws 1",
    threadId: "th-2",
  });
  expect(tabPlace("/agents/a1?tab=tools")).toEqual({
    type: "agent",
    agentId: "a1",
    tab: "tools",
  });
  expect(tabPlace("/agents/a1?tab=memory")).toEqual({
    type: "agent",
    agentId: "a1",
    tab: "memory",
  });
  expect(tabPlace("/agents/a1?tab=library")).toEqual({
    type: "agent",
    agentId: "a1",
    tab: "library",
  });
  expect(tabPlace("/agents/a1?tab=nope")).toMatchObject({ tab: undefined });
  expect(tabPlace("/settings?section=security")).toEqual({
    type: "settings",
    section: "security",
  });
  expect(tabPlace("/w/a/settings?section=mcp")).toEqual({
    type: "workspaceSettings",
    workspaceId: "a",
    section: "mcp",
  });
  expect(tabPlace("/settings")).toEqual({
    type: "settings",
    section: "profile",
  });
});

test("a workspace's spaces are places of their own", () => {
  expect(tabPlace("/w/a/agent-talks")).toMatchObject({
    type: "space",
    space: "agentTalks",
  });
  expect(tabPlace("/w/a/library?tab=memory")).toMatchObject({
    space: "library",
    view: "memory",
  });
  expect(tabPlace("/w/a/artifacts")).toMatchObject({ space: "artifacts" });
  expect(tabPlace("/w/a/artifacts/th-2")).toEqual({
    type: "making",
    workspaceId: "a",
    threadId: "th-2",
  });
  expect(tabPlace("/w/a")).toEqual({ type: "workspace", workspaceId: "a" });
});

test("the shortcut follows the keyboard: ⌘ on Apple, Ctrl elsewhere", () => {
  expect(shortcutLabel("K", true)).toBe("⌘K");
  expect(shortcutLabel("K", false)).toBe("Ctrl K");
  const ctrl = { metaKey: false, ctrlKey: true };
  expect(commandHeld(ctrl, true)).toBe(false);
  expect(commandHeld(ctrl, false)).toBe(true);
});

test("a new tab starts on the day of the space one is in", () => {
  expect(newTabHref("ws 1")).toBe("/w/ws%201/today");
  expect(tabPlace(newTabHref("ws 1"))).toEqual({
    type: "today",
    workspaceId: "ws 1",
  });
  expect(newTabHref(undefined)).toBe("/");
});
