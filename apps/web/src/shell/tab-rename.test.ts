import { expect, test } from "vitest";
import { followNavigation, renameTab, type TabsState } from "./tabs-model.ts";

const one: TabsState = { tabs: [{ id: "a", href: "/agents" }], activeId: "a" };

test("a typed name stays while the tab moves, and empty removes it", () => {
  const named = renameTab(one, "a", "  Veille  ");
  expect(followNavigation(named, "/settings").tabs[0]).toEqual({
    id: "a",
    href: "/settings",
    name: "Veille",
  });
  expect(renameTab(named, "a", " ").tabs[0]).toEqual(one.tabs[0]);
});
