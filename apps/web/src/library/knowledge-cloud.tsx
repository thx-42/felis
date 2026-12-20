import type { Knowledge } from "@felis/shared";
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
} from "d3-force";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

function layout(graph: Knowledge) {
  const nodes = graph.nodes.map((node) => ({
    ...node,
    x: Number.NaN,
    y: Number.NaN,
  }));
  const edges = graph.edges.map((edge) => ({
    source: edge.from,
    target: edge.to,
  }));
  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      "links",
      forceLink<(typeof nodes)[number], (typeof edges)[number]>(edges)
        .id((n) => n.id)
        .distance(100),
    )
    .force("charge", forceManyBody().strength(-180))
    .force("center", forceCenter())
    .force("collision", forceCollide(46));
  simulation.tick(120);
  const width = Math.max(340, ...nodes.map((n) => Math.abs(n.x) * 2 + 120));
  const height = Math.max(280, ...nodes.map((n) => Math.abs(n.y) * 2 + 70));
  return {
    nodes,
    positions: new Map(nodes.map((n) => [n.id, n])),
    width,
    height,
  };
}

export default function KnowledgeCloud({
  graph,
  selected,
  onSelect,
}: {
  graph: Knowledge;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const { nodes, positions, width, height } = useMemo(
    () => layout(graph),
    [graph],
  );
  return (
    <div className="card max-h-[50vh] overflow-auto">
      <div className="relative mx-auto" style={{ width, height }}>
        <svg
          aria-hidden="true"
          width={width}
          height={height}
          viewBox={[-width / 2, -height / 2, width, height].join(" ")}
        >
          {graph.edges.map((edge) => {
            const a = positions.get(edge.from),
              b = positions.get(edge.to);
            return (
              <line
                key={JSON.stringify(edge)}
                x1={a?.x}
                y1={a?.y}
                x2={b?.x}
                y2={b?.y}
                className={
                  selected === edge.from || selected === edge.to
                    ? "stroke-accent"
                    : "stroke-line-2"
                }
              />
            );
          })}
        </svg>
        {nodes.map((node) => (
          <button
            type="button"
            key={node.id}
            onClick={() => onSelect(node.id)}
            aria-pressed={selected === node.id}
            className="absolute flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 text-xs"
            style={{ left: node.x + width / 2, top: node.y + height / 2 }}
            title={node.label}
          >
            <span
              className={
                selected === node.id
                  ? "size-5 rounded-full bg-accent ring-4 ring-accent-soft"
                  : "size-4 rounded-full border-2 border-accent bg-surface"
              }
            />
            <span className="sr-only">
              {t(`library.knowledge.${node.kind}`)}
            </span>
            <span className="max-w-full truncate rounded bg-surface px-1">
              {node.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
