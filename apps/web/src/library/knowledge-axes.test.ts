import type { Knowledge } from "@felis/shared";
import { expect, test } from "vitest";
import { axesOf, loudPoints, overview } from "./knowledge-axes.ts";

const link = {
  label: null,
  confirmed: true,
  evidence: "",
  sources: [],
  confidence: 100,
};
const party = (from: string, to: string) => ({
  ...link,
  from,
  to,
  kind: "party" as const,
});
/** Julien and Camille in three files, the bank in one of them, the school with Camille only. */
const graph: Knowledge = {
  circles: [],
  nodes: [
    { id: "julien", label: "Julien", kind: "person" },
    { id: "camille", label: "Camille", kind: "person" },
    { id: "bank", label: "Banque", kind: "company" },
    { id: "school", label: "École", kind: "company" },
    { id: "a.pdf", label: "A", kind: "file" },
    { id: "b.pdf", label: "B", kind: "file" },
    { id: "c.pdf", label: "C", kind: "file" },
    { id: "d.pdf", label: "D", kind: "file" },
    { id: "ref", label: "1234", kind: "value" },
  ],
  edges: [
    party("a.pdf", "julien"),
    party("a.pdf", "camille"),
    party("b.pdf", "julien"),
    party("b.pdf", "camille"),
    party("c.pdf", "julien"),
    party("c.pdf", "camille"),
    party("c.pdf", "bank"),
    party("d.pdf", "camille"),
    party("d.pdf", "school"),
    { ...link, from: "julien", to: "bank", kind: "phone" },
    { ...link, from: "bank", to: "ref", kind: "reference" },
  ],
};

test("files become ties between those they name, and only the major ones are drawn", () => {
  const axes = axesOf(graph);
  expect(axes.map((a) => [a.from, a.to, a.files, a.weight])).toEqual([
    ["camille", "julien", 3, 2.5],
    ["bank", "julien", 1, 1.5],
    ["camille", "school", 1, 1],
    ["bank", "camille", 1, 0.5],
  ]);
  const map = overview(graph, axes, new Set(["person", "company", "value"]));
  // The number only the bank has says nothing between people.
  expect(map.nodes.map((n) => n.id)).toEqual([
    "julien",
    "camille",
    "bank",
    "school",
  ]);
  expect(map.edges.map((e) => `${e.from}-${e.to}`)).toEqual([
    "camille-julien",
    "bank-julien",
    "camille-school",
  ]);
  const people = overview(graph, axes, new Set(["person"]));
  expect(people.edges).toHaveLength(1);
});

test("a crowded map names the most tied points, and the chosen one", () => {
  const points = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}` }));
  const edges = points.slice(1).map(({ id }) => party("p0", id));
  expect(loudPoints(edges, points.slice(0, 40), null, "")).toBeNull();
  const loud = loudPoints(edges, points, null, "p59");
  expect(loud?.size).toBe(15);
  expect(loud?.has("p0") && loud.has("p59")).toBe(true);
});
