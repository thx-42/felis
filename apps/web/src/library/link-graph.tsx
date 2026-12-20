import type { LibraryGraph } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { newHref, noteHref } from "./wiki-markdown.ts";

type GraphNode = LibraryGraph["nodes"][number];

type Placed = {
  key: string;
  node: GraphNode;
  center: boolean;
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: "start" | "middle" | "end";
  radius: number;
};

const width = 180;
const height = 148;
const cx = width / 2;
const cy = height / 2 - 2;

function labelWidth(title: string): string {
  return title.length > 16 ? `${title.slice(0, 15)}…` : title;
}

function neighbourPosition(
  index: number,
  count: number,
): { x: number; y: number } {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  return {
    x: cx + Math.cos(angle) * 62,
    y: cy + Math.sin(angle) * 48,
  };
}

function labelPlacement(x: number, y: number) {
  if (Math.abs(x - cx) < 6) {
    return {
      labelX: x,
      labelY: y + (y < cy ? -9 : 15),
      anchor: "middle" as const,
    };
  }
  return x < cx
    ? { labelX: x - 8, labelY: y + 4, anchor: "end" as const }
    : { labelX: x + 8, labelY: y + 4, anchor: "start" as const };
}

function placeNodes(
  nodes: readonly GraphNode[],
  currentPath: string,
): Placed[] {
  const center = nodes.find((node) => node.path === currentPath) ?? nodes[0];
  if (center === undefined) return [];
  const neighbours = nodes.filter((node) => node !== center);
  const placed: Placed[] = [
    {
      key: "center",
      node: center,
      center: true,
      x: cx,
      y: cy,
      labelX: cx,
      labelY: cy + 17,
      anchor: "middle",
      radius: 6,
    },
  ];
  neighbours.forEach((node, index) => {
    const point = neighbourPosition(index, neighbours.length);
    placed.push({
      key: `${node.id}:${index}`,
      node,
      center: false,
      x: point.x,
      y: point.y,
      ...labelPlacement(point.x, point.y),
      radius: 4,
    });
  });
  return placed;
}

function Dot({ entry }: { entry: Placed }) {
  return (
    <>
      <circle
        cx={entry.x}
        cy={entry.y}
        r={entry.radius}
        className="fill-accent"
      />
      <text
        x={entry.labelX}
        y={entry.labelY}
        textAnchor={entry.anchor}
        className="fill-ink text-[10px]"
      >
        {labelWidth(entry.node.title)}
      </text>
    </>
  );
}

/** The current note in the middle, its neighbours on a circle. */
export function LinkGraph({
  graph,
  currentPath,
  onOpen,
  onCreate,
}: {
  graph: LibraryGraph;
  currentPath: string;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const placed = placeNodes(graph.nodes, currentPath);
  const center = placed.find((entry) => entry.center);
  const neighbours = placed.filter((entry) => !entry.center);
  const title = center?.node.title ?? "";
  const activate = (node: GraphNode) => {
    if (node.kind === "person") return;
    if (node.path === null) onCreate(node.title);
    else onOpen(node.path);
  };
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      aria-label={t("notes.graphLabel", { title })}
      className="card h-auto w-full bg-surface p-1.5"
    >
      <title>{t("notes.graphLabel", { title })}</title>
      {neighbours.map((entry) => (
        <line
          key={`edge:${entry.key}`}
          x1={cx}
          y1={cy}
          x2={entry.x}
          y2={entry.y}
          className="stroke-line-2"
        />
      ))}
      {center === undefined ? null : (
        <g>
          <title>{center.node.title}</title>
          <Dot entry={center} />
        </g>
      )}
      {neighbours.map((entry) =>
        entry.node.kind === "person" ? (
          <g key={entry.key}>
            <title>{entry.node.title}</title>
            <Dot entry={entry} />
          </g>
        ) : (
          <a
            key={entry.key}
            href={
              entry.node.path === null
                ? newHref(entry.node.title)
                : noteHref(entry.node.path)
            }
            aria-label={t(
              entry.node.path === null ? "notes.createNote" : "notes.openNote",
              { title: entry.node.title },
            )}
            className="cursor-pointer"
            onClick={(event) => {
              event.preventDefault();
              activate(entry.node);
            }}
          >
            <title>{entry.node.title}</title>
            <Dot entry={entry} />
          </a>
        ),
      )}
    </svg>
  );
}
