import type { Knowledge } from "@felis/shared";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from "d3-force";

export type Point = Knowledge["nodes"][number];
export type Link = Knowledge["edges"][number];
/** What a point stands for on the map: a value point takes the kind of what it shares. */
export type Shape = "self" | "person" | "company" | "file" | Link["kind"];
export type Placed = Point & { x: number; y: number; shape: Shape };

export const shareKinds = new Set<Link["kind"]>([
  "address",
  "phone",
  "email",
  "identifier",
  "reference",
]);

function shapeOf(point: Point, edges: Link[]): Shape {
  if (point.self) return "self";
  if (point.kind !== "value") return point.kind;
  const edge = edges.find((e) => e.to === point.id || e.from === point.id);
  return edge?.kind ?? "reference";
}

/** Places the points once: a value point pulls what shares it close. */
export function layout(graph: Knowledge): Placed[] {
  const nodes = graph.nodes.map((node) => ({
    ...node,
    shape: shapeOf(node, graph.edges),
    x: Number.NaN,
    y: Number.NaN,
  }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges
    .filter((e) => ids.has(e.from) && ids.has(e.to))
    .map((e) => ({ source: e.from, target: e.to, kind: e.kind }));
  forceSimulation(nodes)
    .stop()
    .force(
      "links",
      forceLink<(typeof nodes)[number], (typeof edges)[number]>(edges)
        .id((n) => n.id)
        .distance((e) => (shareKinds.has(e.kind) ? 90 : 130)),
    )
    .force("charge", forceManyBody().strength(-420))
    .force("center", forceCenter())
    .force("collision", forceCollide(56))
    .tick(300);
  return nodes;
}

/** The points and links directly around one point. */
export function neighborhood(edges: Link[], id: string) {
  const near = new Set([id]);
  for (const e of edges) {
    if (e.from === id) near.add(e.to);
    if (e.to === id) near.add(e.from);
  }
  return near;
}

/** Two letters for a round or square point: "M. et Mme Martin" gives "MM". */
export function initials(label: string) {
  const words = label
    .split(/[\s·-]+/)
    .filter((w) => /^\p{Lu}/u.test(w) || w.length > 3);
  return words
    .slice(0, 2)
    .map((w) => w.replace(/[^\p{L}\d]/gu, "").charAt(0))
    .join("")
    .toUpperCase();
}

export function fold(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
