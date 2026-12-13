import { z } from "zod";

export const paneKindSchema = z.enum([
  "chat",
  "browser",
  "code",
  "term",
  "vm",
  "diff",
]);
export type PaneKind = z.infer<typeof paneKindSchema>;

/** The tools the toolbar opens and closes; a conversation is always there. */
export const toolKinds = ["browser", "code", "term", "vm"] as const;

export type Leaf = {
  type: "pane";
  id: string;
  kind: PaneKind;
};
export type Split = {
  type: "split";
  id: string;
  direction: "row" | "col";
  children: PaneNode[];
};
export type PaneNode = Leaf | Split;

export const paneNodeSchema: z.ZodType<PaneNode> = z.lazy(() =>
  z.union([
    z.object({
      type: z.literal("pane"),
      id: z.string().min(1),
      kind: paneKindSchema,
    }),
    z.object({
      type: z.literal("split"),
      id: z.string().min(1),
      direction: z.enum(["row", "col"]),
      children: z.array(paneNodeSchema).min(2),
    }),
  ]),
);

/** The smallest a pane may be: it stays readable whatever is cut around it. */
export const MIN_WIDTH = 340;
export const MIN_HEIGHT = 220;

export type Ids = () => string;

export function chatTree(id: string): Leaf {
  return { type: "pane", id, kind: "chat" };
}

export function leaves(node: PaneNode): Leaf[] {
  return node.type === "pane" ? [node] : node.children.flatMap(leaves);
}

/** The smallest size a node takes along an axis: its panes' minimums, summed or not. */
export function minAlong(node: PaneNode, axis: "row" | "col"): number {
  if (node.type === "pane") return axis === "row" ? MIN_WIDTH : MIN_HEIGHT;
  const sizes = node.children.map((child) => minAlong(child, axis));
  return node.direction === axis
    ? sizes.reduce((sum, size) => sum + size, 0)
    : Math.max(...sizes);
}

function mapNode(node: PaneNode, change: (leaf: Leaf) => PaneNode): PaneNode {
  if (node.type === "pane") return change(node);
  return {
    ...node,
    children: node.children.map((child) => mapNode(child, change)),
  };
}

/** Cuts a pane in two; the new one, of the given kind, comes after it. */
export function splitPane(
  tree: PaneNode,
  paneId: string,
  direction: "row" | "col",
  kind: PaneKind,
  ids: Ids,
): { tree: PaneNode; added: string } {
  const added = ids();
  const next = mapNode(tree, (leaf) =>
    leaf.id === paneId
      ? {
          type: "split",
          id: ids(),
          direction,
          children: [leaf, { type: "pane", id: added, kind }],
        }
      : leaf,
  );
  return { tree: flatten(next), added };
}

/** A split inside a split of the same direction is one split with more children. */
function flatten(node: PaneNode): PaneNode {
  if (node.type === "pane") return node;
  const children = node.children.flatMap((child) => {
    const inner = flatten(child);
    return inner.type === "split" && inner.direction === node.direction
      ? inner.children
      : [inner];
  });
  return { ...node, children };
}

/** Removes a pane; the last one stays. */
export function closePane(tree: PaneNode, paneId: string): PaneNode {
  if (leaves(tree).length <= 1) return tree;
  const prune = (node: PaneNode): PaneNode | undefined => {
    if (node.type === "pane") return node.id === paneId ? undefined : node;
    const children = node.children.flatMap((child) => prune(child) ?? []);
    if (children.length === 0) return undefined;
    const [only] = children;
    return children.length === 1 && only !== undefined
      ? only
      : { ...node, children };
  };
  return flatten(prune(tree) ?? tree);
}

export function setKind(
  tree: PaneNode,
  paneId: string,
  kind: PaneKind,
): PaneNode {
  return mapNode(tree, (leaf) =>
    leaf.id === paneId ? { ...leaf, kind } : leaf,
  );
}

export type Room = (paneId: string) => "row" | "col" | undefined;

/**
 * What a tool button does: it closes the tool's pane if one is open; else cuts
 * the roomiest pane that can still give both halves their minimum; else makes
 * the latest tool pane that is not in focus into this tool.
 */
export function toggleTool(
  tree: PaneNode,
  kind: PaneKind,
  focus: string,
  room: Room,
  area: (paneId: string) => number,
  ids: Ids,
): { tree: PaneNode; focus: string; replaced?: PaneKind } {
  const all = leaves(tree);
  const open = all.find((leaf) => leaf.kind === kind);
  if (open !== undefined) {
    const next = closePane(tree, open.id);
    const stillThere = leaves(next).some((leaf) => leaf.id === focus);
    return {
      tree: next,
      focus: stillThere ? focus : (leaves(next)[0]?.id ?? focus),
    };
  }
  const best = [...all]
    .filter((leaf) => room(leaf.id) !== undefined)
    .sort((a, b) => area(b.id) - area(a.id))[0];
  const direction = best === undefined ? undefined : room(best.id);
  if (best !== undefined && direction !== undefined) {
    const cut = splitPane(tree, best.id, direction, kind, ids);
    return { tree: cut.tree, focus: cut.added };
  }
  const victim =
    [...all]
      .reverse()
      .find((leaf) => leaf.kind !== "chat" && leaf.id !== focus) ??
    all[all.length - 1];
  if (victim === undefined) return { tree, focus };
  return {
    tree: setKind(tree, victim.id, kind),
    focus: victim.id,
    replaced: victim.kind,
  };
}

/** Whether a pane of this size can be cut in this direction and keep both halves. */
export function canCut(
  size: { width: number; height: number },
  direction: "row" | "col",
): boolean {
  return direction === "row"
    ? size.width >= 2 * MIN_WIDTH
    : size.height >= 2 * MIN_HEIGHT;
}

/** The direction to cut a pane of this size in, if any: along its longer side. */
export function roomFor(size: {
  width: number;
  height: number;
}): "row" | "col" | undefined {
  const row = canCut(size, "row");
  const col = canCut(size, "col");
  if (row && col) return size.width >= size.height * 1.3 ? "row" : "col";
  return row ? "row" : col ? "col" : undefined;
}
