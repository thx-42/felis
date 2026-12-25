import type { Knowledge } from "@felis/shared";
import type { Link } from "./knowledge-layout.ts";
import type { Family } from "./knowledge-point.tsx";

/** One line between two people or companies: everything that ties them, added up. */
export type Axis = Link & { weight: number; files: number };

const isEntity = (kind: Knowledge["nodes"][number]["kind"]) =>
  kind === "person" || kind === "company";

/** Who each file names. */
function namedIn(graph: Knowledge, entities: Set<string>) {
  const files = new Map<string, Set<string>>(
    graph.nodes.filter((n) => n.kind === "file").map((n) => [n.id, new Set()]),
  );
  for (const { from, to } of graph.edges) {
    if (entities.has(to)) files.get(from)?.add(to);
    if (entities.has(from)) files.get(to)?.add(from);
  }
  return files;
}

/**
 * The ties between people and companies, strongest first. A file ties those it
 * names, all the less as it names many; what they share directly counts as one.
 */
export function axesOf(graph: Knowledge): Axis[] {
  const entities = new Set(
    graph.nodes.filter((n) => isEntity(n.kind)).map((n) => n.id),
  );
  const axes = new Map<string, Axis>();
  const tie = (a: string, b: string, weight: number, edge?: Link) => {
    const [from, to] = a < b ? [a, b] : [b, a];
    const key = `${from}\u0000${to}`;
    const axis = axes.get(key) ?? {
      from,
      to,
      kind: edge?.kind ?? "party",
      label: null,
      confirmed: false,
      evidence: "",
      sources: [],
      confidence: 0,
      weight: 0,
      files: 0,
    };
    axis.weight += weight;
    axis.confirmed ||= edge?.confirmed ?? true;
    axis.confidence = Math.max(axis.confidence, edge?.confidence ?? 100);
    if (!edge) axis.files += 1;
    axes.set(key, axis);
  };
  for (const edge of graph.edges)
    if (entities.has(edge.from) && entities.has(edge.to))
      tie(edge.from, edge.to, 1, edge);
  for (const named of namedIn(graph, entities).values()) {
    const all = [...named];
    for (const [index, a] of all.entries())
      for (const b of all.slice(0, index)) tie(a, b, 1 / (all.length - 1));
  }
  return [...axes.values()].sort((a, b) => b.weight - a.weight);
}

/** The strongest tie of each person or company: enough to read who goes with whom. */
export function majorAxes(axes: Axis[]): Axis[] {
  const seen = new Set<string>();
  return axes.filter(({ from, to }) => {
    const first = !seen.has(from) || !seen.has(to);
    seen.add(from).add(to);
    return first;
  });
}

/** The map without its files: people and companies, and only their major ties. */
export function overview(
  graph: Knowledge,
  axes: Axis[],
  shown: Set<Family>,
): Knowledge {
  const kept = new Set(
    graph.nodes
      .filter(
        (n) =>
          (n.kind === "person" || n.kind === "company") && shown.has(n.kind),
      )
      .map((n) => n.id),
  );
  const edges: Link[] = majorAxes(
    axes.filter((axis) => kept.has(axis.from) && kept.has(axis.to)),
  );
  // Who is tied to nobody has no place on a map of ties.
  const tied = new Set(edges.flatMap((e) => [e.from, e.to]));
  if (shown.has("value")) {
    // An address or a number only says something here when two of them share it.
    for (const node of graph.nodes) {
      if (node.kind !== "value") continue;
      const ties = graph.edges.filter(
        (e) => e.to === node.id && kept.has(e.from),
      );
      if (ties.length < 2) continue;
      for (const id of [node.id, ...ties.map((e) => e.from)]) tied.add(id);
      edges.push(...ties);
    }
  }
  return {
    circles: graph.circles,
    nodes: graph.nodes.filter((n) => tied.has(n.id)),
    edges,
  };
}

/** Beyond this many points, only the most tied are named; the others wait for the pointer. */
const crowd = 40;
const namedAtMost = 14;

/** The points that carry their name, or null when there is room for all. */
export function loudPoints(
  edges: Link[],
  points: { id: string }[],
  lit: Set<string> | null,
  focus: string,
): Set<string> | null {
  if (points.length <= crowd) return null;
  const weights = new Map<string, number>();
  for (const edge of edges) {
    const weight = "weight" in edge ? Number(edge.weight) : 1;
    for (const id of [edge.from, edge.to])
      weights.set(id, (weights.get(id) ?? 0) + weight);
  }
  // Few lit points are all named; many keep the names already on the map.
  const narrow = lit !== null && (focus === "" || lit.size <= namedAtMost);
  const ranked = points
    .map((p) => p.id)
    .filter((id) => !narrow || lit?.has(id))
    .sort((a, b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0));
  const loud = new Set(ranked.slice(0, namedAtMost));
  if (focus) loud.add(focus);
  return loud;
}
