import { describe, expect, it } from "vitest";
import {
  canCut,
  chatTree,
  closePane,
  leaves,
  minAlong,
  paneNodeSchema,
  roomFor,
  splitPane,
  toggleTool,
} from "./pane-tree.ts";

const counter = () => {
  let n = 0;
  return () => `n${++n}`;
};

describe("pane tree", () => {
  it("cuts a pane and keeps same-direction cuts in one split", () => {
    const ids = counter();
    const first = splitPane(chatTree("c"), "c", "row", "term", ids);
    const second = splitPane(first.tree, first.added, "row", "code", ids);
    expect(second.tree.type).toBe("split");
    expect(leaves(second.tree).map((leaf) => leaf.kind)).toEqual([
      "chat",
      "term",
      "code",
    ]);
    // Same direction: still one level.
    expect(second.tree.type === "split" && second.tree.children.length).toBe(3);
  });

  it("closes a pane and collapses what is left, never the last one", () => {
    const ids = counter();
    const cut = splitPane(chatTree("c"), "c", "row", "term", ids);
    const closed = closePane(cut.tree, cut.added);
    expect(closed).toEqual(chatTree("c"));
    expect(closePane(chatTree("c"), "c")).toEqual(chatTree("c"));
  });

  it("adds up minimum sizes along the split axis", () => {
    const ids = counter();
    const row = splitPane(chatTree("c"), "c", "row", "term", ids);
    const grid = splitPane(row.tree, row.added, "col", "code", ids);
    expect(minAlong(grid.tree, "row")).toBe(680);
    expect(minAlong(grid.tree, "col")).toBe(440);
  });

  it("refuses a cut that would leave a half too small", () => {
    expect(canCut({ width: 679, height: 900 }, "row")).toBe(false);
    expect(canCut({ width: 680, height: 900 }, "row")).toBe(true);
    expect(roomFor({ width: 500, height: 300 })).toBeUndefined();
    expect(roomFor({ width: 1100, height: 400 })).toBe("row");
    expect(roomFor({ width: 500, height: 900 })).toBe("col");
  });
});

describe("pane tool buttons", () => {
  it("a tool button closes its pane, or cuts the roomiest, or replaces one", () => {
    const ids = counter();
    const room = (id: string) => (id === "c" ? ("row" as const) : undefined);
    const opened = toggleTool(
      chatTree("c"),
      "browser",
      "c",
      room,
      () => 1,
      ids,
    );
    expect(leaves(opened.tree).map((leaf) => leaf.kind)).toEqual([
      "chat",
      "browser",
    ]);
    const closed = toggleTool(
      opened.tree,
      "browser",
      opened.focus,
      room,
      () => 1,
      ids,
    );
    expect(leaves(closed.tree).map((leaf) => leaf.kind)).toEqual(["chat"]);

    const none = () => undefined;
    const crowded = toggleTool(opened.tree, "term", "c", none, () => 1, ids);
    expect(crowded.replaced).toBe("browser");
    expect(leaves(crowded.tree).map((leaf) => leaf.kind)).toEqual([
      "chat",
      "term",
    ]);
  });

  it("reads a saved layout and refuses a broken one", () => {
    const ids = counter();
    const saved = splitPane(chatTree("c"), "c", "col", "term", ids).tree;
    expect(paneNodeSchema.parse(JSON.parse(JSON.stringify(saved)))).toEqual(
      saved,
    );
    expect(
      paneNodeSchema.safeParse({
        type: "split",
        id: "x",
        direction: "row",
        children: [],
      }).success,
    ).toBe(false);
  });
});
