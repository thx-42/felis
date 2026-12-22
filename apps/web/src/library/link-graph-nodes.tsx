import type { LibraryGraph } from "@felis/shared";
import { useTranslation } from "react-i18next";

export type GraphNode = LibraryGraph["nodes"][number];

export type Placed = {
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

function labelWidth(title: string): string {
  return title.length > 16 ? `${title.slice(0, 15)}…` : title;
}

export function Shape({ entry }: { entry: Placed }) {
  const { node, x, y, radius } = entry;
  if (node.kind === "group") {
    return (
      <g>
        <rect
          x={x - 3}
          y={y - 6}
          width={9}
          height={11}
          rx={1.5}
          className="fill-surface stroke-accent"
          strokeWidth={1.1}
        />
        <rect
          x={x - 6}
          y={y - 4}
          width={9}
          height={11}
          rx={1.5}
          className="fill-surface stroke-accent"
          strokeWidth={1.3}
        />
      </g>
    );
  }
  if (node.kind === "document") {
    const w = entry.center ? 11 : 8;
    const h = entry.center ? 14 : 10;
    return (
      <rect
        x={x - w / 2}
        y={y - h / 2}
        width={w}
        height={h}
        rx={1.5}
        className="fill-surface stroke-accent"
        strokeWidth={1.3}
      />
    );
  }
  return (
    <circle
      cx={x}
      cy={y}
      r={radius}
      className={
        node.kind === "person" ? "fill-surface stroke-line-2" : "fill-accent"
      }
      strokeWidth={node.kind === "person" ? 1.2 : undefined}
    />
  );
}

const unnamedGroups = {
  "group:none": "library.files.uncategorized",
  "group:other-types": "library.files.otherTypes",
  "group:other-people": "library.files.otherPeople",
} as const;

/** A category's own name, or ours for what has none. */
function useNodeTitle(node: GraphNode): string {
  const { t } = useTranslation("rooms");
  const key = unnamedGroups[node.id as keyof typeof unnamedGroups];
  return node.kind === "group" && key !== undefined ? t(key) : node.title;
}

export function GroupNode({ entry }: { entry: Placed }) {
  const title = useNodeTitle(entry.node);
  return (
    <g>
      <title>{`${title} (${entry.node.count ?? 0})`}</title>
      <Shape entry={entry} />
      <NodeLabel entry={entry} />
    </g>
  );
}

export function NodeLabel({ entry }: { entry: Placed }) {
  const { node } = entry;
  const rawTitle = useNodeTitle(node);
  const label =
    node.kind === "group" && node.count !== undefined
      ? `${labelWidth(rawTitle)} (${node.count})`
      : labelWidth(rawTitle);
  return (
    <text
      x={entry.labelX}
      y={entry.labelY}
      textAnchor={entry.anchor}
      className="fill-ink text-[10px]"
    >
      {label}
    </text>
  );
}
