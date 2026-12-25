import type { LibraryGraph } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  type GraphNode,
  GroupNode,
  NodeLabel,
  type Placed,
  Shape,
} from "./link-graph-nodes.tsx";
import { newHref, noteHref } from "./wiki-markdown.ts";

const width = 180;
const height = 148;
const cx = width / 2;
const cy = height / 2 - 2;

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

function cardIdOf(node: GraphNode): string {
  return node.id.startsWith("person:")
    ? node.id.slice("person:".length)
    : node.id;
}

function personHref(workspaceId: string, node: GraphNode): string {
  return `/w/${encodeURIComponent(workspaceId)}/people?card=${encodeURIComponent(cardIdOf(node))}`;
}

function PersonNode({
  entry,
  workspaceId,
  onActivate,
}: {
  entry: Placed;
  workspaceId: string | undefined;
  onActivate: (node: GraphNode) => void;
}) {
  const { t } = useTranslation("rooms");
  const node = entry.node;
  const body = (
    <>
      <title>{node.title}</title>
      <Shape entry={entry} />
      <NodeLabel entry={entry} />
    </>
  );
  if (workspaceId === undefined) return <g>{body}</g>;
  return (
    <a
      href={personHref(workspaceId, node)}
      aria-label={t("notes.openPerson", { name: node.title })}
      className="cursor-pointer"
      onClick={(event) => {
        event.preventDefault();
        onActivate(node);
      }}
    >
      {body}
    </a>
  );
}

function LeafNode({
  entry,
  onActivate,
}: {
  entry: Placed;
  onActivate: (node: GraphNode) => void;
}) {
  const { t } = useTranslation("rooms");
  const node = entry.node;
  return (
    <a
      href={node.path === null ? newHref(node.title) : noteHref(node.path)}
      aria-label={t(
        node.path === null ? "notes.createNote" : "notes.openNote",
        { title: node.title },
      )}
      className="cursor-pointer"
      onClick={(event) => {
        event.preventDefault();
        onActivate(node);
      }}
    >
      <title>{node.title}</title>
      <Shape entry={entry} />
      <NodeLabel entry={entry} />
    </a>
  );
}

/** The current note in the middle, its neighbours on a circle. */
export function LinkGraph({
  graph,
  currentPath,
  workspaceId,
  onOpen,
  onCreate,
}: {
  graph: LibraryGraph;
  currentPath: string;
  workspaceId?: string | undefined;
  onOpen: (path: string) => void;
  onCreate: (target: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const placed = placeNodes(graph.nodes, currentPath);
  const center = placed.find((entry) => entry.center);
  const neighbours = placed.filter((entry) => !entry.center);
  const title = center?.node.title ?? "";
  const activate = (node: GraphNode) => {
    if (node.kind === "person") {
      if (workspaceId === undefined) return;
      void navigate({
        to: "/w/$workspaceId/people",
        params: { workspaceId },
        search: { card: cardIdOf(node) },
      });
      return;
    }
    if (node.path === null) onCreate(node.title);
    else onOpen(node.path);
  };
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      aria-label={t("notes.graphLabel", { title })}
      className="mx-auto block h-auto w-full max-w-[300px] overflow-visible"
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
          <Shape entry={center} />
          <NodeLabel entry={center} />
        </g>
      )}
      {neighbours.map((entry) =>
        entry.node.kind === "group" ? (
          <GroupNode key={entry.key} entry={entry} />
        ) : entry.node.kind === "person" ? (
          <PersonNode
            key={entry.key}
            entry={entry}
            workspaceId={workspaceId}
            onActivate={activate}
          />
        ) : (
          <LeafNode key={entry.key} entry={entry} onActivate={activate} />
        ),
      )}
    </svg>
  );
}
