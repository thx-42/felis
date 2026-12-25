import type { Knowledge } from "@felis/shared";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";
import { loudPoints } from "./knowledge-axes.ts";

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

export function shapeOf(point: Point, edges: Link[]): Shape {
  if (point.self) return "self";
  if (point.kind !== "value") return point.kind;
  const edge = edges.find((e) => e.to === point.id || e.from === point.id);
  return edge?.kind ?? "reference";
}

export type MapView = "links" | "circles";

/** Where each circle gathers its cards, on a ring around the middle. */
function circleCenters(graph: Knowledge) {
  const used = graph.circles.filter((c) =>
    graph.nodes.some((n) => n.circleId === c.id),
  );
  const radius = used.length > 1 ? 150 * used.length : 0;
  return new Map(
    used.map((c, index) => {
      const angle = (2 * Math.PI * index) / used.length;
      return [
        c.id,
        { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius },
      ];
    }),
  );
}

const idOf = (end: string | Point) => (typeof end === "string" ? end : end.id);

/**
 * Places the points once. By links, a value point pulls what shares it close;
 * by circles, each card is drawn towards its circle and shared values are left out.
 */
export function layout(graph: Knowledge, view: MapView = "links"): Placed[] {
  const kept =
    view === "circles"
      ? graph.nodes.filter((n) => n.kind !== "value")
      : graph.nodes;
  const nodes = kept.map((node) => ({
    ...node,
    shape: shapeOf(node, graph.edges),
    x: Number.NaN,
    y: Number.NaN,
  }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = graph.edges
    .filter((e) => ids.has(e.from) && ids.has(e.to))
    .map((e) => ({ source: e.from, target: e.to, kind: e.kind }));
  const centers = circleCenters(graph);
  // On a crowded map, the named points are drawn larger: they need more room.
  const loud = loudPoints(graph.edges, nodes, null, "");
  const wide = (id: string) => loud?.has(id) ?? false;
  const center = (n: Point) =>
    view === "circles" && n.circleId ? centers.get(n.circleId) : undefined;
  // Without circles, a light pull keeps what nothing links from drifting away.
  // Softer sideways: the map is wider than it is tall.
  const [pullX, pullY] = view === "circles" ? [0.3, 0.3] : [0.05, 0.11];
  forceSimulation(nodes)
    .stop()
    .force(
      "circleX",
      forceX<(typeof nodes)[number]>((n) => center(n)?.x ?? 0).strength(pullX),
    )
    .force(
      "circleY",
      forceY<(typeof nodes)[number]>((n) => center(n)?.y ?? 0).strength(pullY),
    )
    .force(
      "links",
      forceLink<(typeof nodes)[number], (typeof edges)[number]>(edges)
        .id((n) => n.id)
        .distance((e) => {
          if (wide(idOf(e.source)) && wide(idOf(e.target))) return 300;
          return shareKinds.has(e.kind) ? 90 : 130;
        }),
    )
    .force("charge", forceManyBody().strength(-420))
    .force("center", forceCenter())
    .force(
      "collision",
      forceCollide<(typeof nodes)[number]>((n) =>
        wide(n.id) ? 105 : loud ? 34 : 56,
      ),
    )
    .tick(300);
  return nodes;
}

/** A stable identity for one link: the server can emit exact duplicates. */
export function edgeKey(edge: Link) {
  return [
    edge.from,
    edge.to,
    edge.kind,
    edge.confirmed ? "1" : "0",
    edge.label ?? "",
    edge.evidence,
    edge.confidence,
    edge.sources.join("\u0000"),
  ].join("\u0001");
}

/** Keeps one link per identity, so each drawn line and label has its own key. */
export function uniqueLinks(edges: Link[]) {
  const seen = new Set<string>();
  return edges.filter((edge) => {
    const key = edgeKey(edge);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
