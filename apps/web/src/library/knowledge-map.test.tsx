// @vitest-environment happy-dom
import type { Knowledge } from "@felis/shared";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { layout } from "./knowledge-layout.ts";
import KnowledgeMap from "./knowledge-map.tsx";
import { type Family, families, familyOf } from "./knowledge-point.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const link = { label: null, confirmed: true, sources: [], confidence: 100 };
const graph: Knowledge = {
  circles: [
    { id: "home", name: "Foyer Martin" },
    { id: "work", name: "Travail" },
  ],
  nodes: [
    {
      id: "leo",
      label: "Léo Martin",
      kind: "person",
      self: true,
      circleId: "home",
    },
    {
      id: "parents",
      label: "M. et Mme Martin",
      kind: "person",
      circleId: "home",
    },
    { id: "boss", label: "Ana Directrice", kind: "person", circleId: "work" },
    { id: "addr", label: "12 rue des Lilas 77000", kind: "value" },
    { id: "doc", label: "Devis toiture", kind: "file" },
  ],
  edges: [
    {
      ...link,
      from: "leo",
      to: "addr",
      kind: "address",
      evidence: "12 rue des Lilas",
    },
    {
      ...link,
      from: "parents",
      to: "addr",
      kind: "address",
      evidence: "12 rue des Lilas",
    },
    {
      ...link,
      from: "leo",
      to: "parents",
      kind: "household",
      confirmed: false,
      confidence: 85,
      evidence: "même adresse",
    },
    { ...link, from: "doc", to: "leo", kind: "party", evidence: "Devis" },
    { ...link, from: "doc", to: "leo", kind: "party", evidence: "Devis" },
    {
      ...link,
      from: "doc",
      to: "leo",
      kind: "party",
      evidence: "Signataire",
    },
    { ...link, from: "doc", to: "boss", kind: "relation", evidence: "Client" },
  ],
};

type Shown = Set<Family>;
const all = new Set<Family>(families);

function render(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(node));
  return {
    host,
    update(next: ReactNode) {
      act(() => root.render(next));
    },
  };
}

function mapProps(opts: {
  view: "links" | "circles";
  shown?: Shown;
  query?: string;
  focus?: string;
}) {
  return {
    workspaceId: "ws",
    graph,
    focus: opts.focus ?? "",
    onFocus: () => undefined,
    shown: opts.shown ?? all,
    query: opts.query ?? "",
    view: opts.view,
  };
}

function lines(host: HTMLElement) {
  return [...host.querySelectorAll("svg line")].map((line) => ({
    x1: Number(line.getAttribute("x1")),
    y1: Number(line.getAttribute("y1")),
    x2: Number(line.getAttribute("x2")),
    y2: Number(line.getAttribute("y2")),
  }));
}

function expectedLines(view: "links" | "circles", shown: Shown) {
  const placed = new Map(
    layout(graph, view)
      .filter((p) => shown.has(familyOf(p.shape)))
      .map((p) => [p.id, p]),
  );
  const seen = new Set<string>();
  return graph.edges
    .filter((e) => {
      const key = JSON.stringify(e);
      if (seen.has(key)) return false;
      seen.add(key);
      return placed.has(e.from) && placed.has(e.to);
    })
    .map((e) => {
      const a = placed.get(e.from);
      const b = placed.get(e.to);
      return `${a?.x},${a?.y},${b?.x},${b?.y}`;
    })
    .sort();
}

function pointButtons(host: HTMLElement) {
  return new Map(
    [...host.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].map(
      (button) => [button.title, button] as const,
    ),
  );
}

function actualLineKeys(host: HTMLElement) {
  return lines(host)
    .map((l) => `${l.x1},${l.y1},${l.x2},${l.y2}`)
    .sort();
}

test("links stay on the point marks across view changes and filters, duplicates included", () => {
  const errors = vi.spyOn(console, "error");
  const map = render(<KnowledgeMap {...mapProps({ view: "links" })} />);

  const placed = new Map(layout(graph, "links").map((p) => [p.id, p]));
  const buttons = pointButtons(map.host);
  expect(buttons.size).toBe(graph.nodes.length);
  for (const point of placed.values()) {
    const button = buttons.get(point.label);
    expect(Number.parseFloat(button?.style.left ?? "")).toBeCloseTo(point.x, 6);
    const half =
      point.kind === "file" ? 15 : familyOf(point.shape) === "value" ? 13 : 20;
    expect(Number.parseFloat(button?.style.top ?? "") + half).toBeCloseTo(
      point.y,
      6,
    );
  }
  expect(actualLineKeys(map.host)).toEqual(expectedLines("links", all));
  expect(lines(map.host)).toHaveLength(6);

  map.update(<KnowledgeMap {...mapProps({ view: "circles" })} />);
  expect(pointButtons(map.host).has("12 rue des Lilas 77000")).toBe(false);
  expect(actualLineKeys(map.host)).toEqual(expectedLines("circles", all));
  expect(lines(map.host)).toHaveLength(4);

  map.update(<KnowledgeMap {...mapProps({ view: "links" })} />);
  expect(pointButtons(map.host).has("12 rue des Lilas 77000")).toBe(true);
  expect(actualLineKeys(map.host)).toEqual(expectedLines("links", all));
  expect(lines(map.host)).toHaveLength(6);

  const noFiles = new Set<Family>(families.filter((f) => f !== "file"));
  map.update(<KnowledgeMap {...mapProps({ view: "links", shown: noFiles })} />);
  expect(pointButtons(map.host).has("Devis toiture")).toBe(false);
  expect(actualLineKeys(map.host)).toEqual(expectedLines("links", noFiles));
  expect(lines(map.host)).toHaveLength(3);

  const peopleOnly = new Set<Family>(["person"]);
  map.update(
    <KnowledgeMap {...mapProps({ view: "links", shown: peopleOnly })} />,
  );
  expect(actualLineKeys(map.host)).toEqual(expectedLines("links", peopleOnly));
  expect(lines(map.host)).toHaveLength(1);

  map.update(
    <KnowledgeMap {...mapProps({ view: "links", shown: new Set<Family>() })} />,
  );
  expect(lines(map.host)).toHaveLength(0);

  expect(
    errors.mock.calls.some((args) =>
      args.some((arg) => String(arg).includes("same key")),
    ),
  ).toBe(false);
});
