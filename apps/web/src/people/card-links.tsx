import type { LibraryGraph, PersonCardDetail } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { initials } from "./people-parts.tsx";
import { useCardGraph } from "./people-queries.ts";

type GraphNode = LibraryGraph["nodes"][number];

const width = 380;
const height = 320;
const cx = width / 2;
const cy = height / 2 - 8;
const ring = 112;

type Placed = { node: GraphNode; x: number; y: number };

function placeNeighbours(nodes: readonly GraphNode[]): Placed[] {
  return nodes.map((node, index) => {
    const angle = (Math.PI * 2 * index) / nodes.length - Math.PI / 2;
    return {
      node,
      x: cx + Math.cos(angle) * ring,
      y: cy + Math.sin(angle) * ring,
    };
  });
}

function label(title: string): string {
  return title.length > 18 ? `${title.slice(0, 17)}…` : title;
}

function cardIdOf(node: GraphNode): string {
  return node.id.startsWith("person:")
    ? node.id.slice("person:".length)
    : node.id;
}

function nodeHref(node: GraphNode, workspaceId: string): string {
  if (node.kind === "person") {
    return `/w/${encodeURIComponent(workspaceId)}/people?card=${encodeURIComponent(cardIdOf(node))}`;
  }
  return `/w/${encodeURIComponent(workspaceId)}/library?tab=files&file=${encodeURIComponent(node.path ?? "")}`;
}

function Neighbour({ entry }: { entry: Placed }) {
  const { node, x, y } = entry;
  const document = node.kind === "document";
  return (
    <>
      {document ? (
        <rect
          data-kind="document"
          x={x - 9}
          y={y - 11}
          width={18}
          height={22}
          rx={3}
          className="fill-surface stroke-accent"
          strokeWidth={1.5}
        />
      ) : (
        <circle
          data-kind="person"
          cx={x}
          cy={y}
          r={11}
          className="fill-surface stroke-line-2"
          strokeWidth={1.5}
        />
      )}
      <text
        x={x}
        y={y + 27}
        textAnchor="middle"
        className="fill-ink text-[12px]"
      >
        {label(node.title)}
      </text>
    </>
  );
}

function Centre({ card }: { card: PersonCardDetail }) {
  const company = card.kind === "company";
  return (
    <>
      {company ? (
        <rect
          x={cx - 24}
          y={cy - 24}
          width={48}
          height={48}
          rx={13}
          className="fill-accent"
        />
      ) : (
        <circle cx={cx} cy={cy} r={24} className="fill-accent" />
      )}
      <text
        x={cx}
        y={cy + 5}
        textAnchor="middle"
        className="fill-accent-ink text-[14px] font-semibold"
      >
        {initials(card.name)}
      </text>
    </>
  );
}

function GraphSvg({
  workspaceId,
  card,
  graph,
  onOpen,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  graph: LibraryGraph;
  onOpen: (node: GraphNode) => void;
}) {
  const { t } = useTranslation("people");
  const centerId = `person:${card.id}`;
  const centre = graph.nodes.find((node) => node.id === centerId);
  const neighbours = graph.nodes.filter((node) => node !== centre);
  const placed = placeNeighbours(neighbours);
  const title = t("card.linksGraphLabel", { name: card.name });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={title}
      className="block h-auto w-full max-w-[380px]"
    >
      <title>{title}</title>
      {placed.map((entry) => (
        <line
          key={`edge:${entry.node.id}`}
          x1={cx}
          y1={cy}
          x2={entry.x}
          y2={entry.y}
          className="stroke-line-2"
        />
      ))}
      <g>
        <title>{card.name}</title>
        <Centre card={card} />
      </g>
      {placed.map((entry) => (
        <a
          key={entry.node.id}
          href={nodeHref(entry.node, workspaceId)}
          className="cursor-pointer"
          onClick={(event) => {
            event.preventDefault();
            onOpen(entry.node);
          }}
        >
          <title>{entry.node.title}</title>
          <Neighbour entry={entry} />
        </a>
      ))}
    </svg>
  );
}

/** The Liens tab: the card at the centre, its documents and relatives around. */
export function CardLinks({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const { t } = useTranslation("people");
  const navigate = useNavigate();
  const graph = useCardGraph(workspaceId, card.id);
  const open = (node: GraphNode) => {
    if (node.kind === "person") {
      const id = cardIdOf(node);
      if (id === card.id) return;
      void navigate({
        to: "/w/$workspaceId/people",
        params: { workspaceId },
        search: { card: id },
      });
      return;
    }
    if (node.path === null) return;
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", file: node.path },
    });
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <div className="card card-pad flex items-center justify-center">
        {graph.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(graph.error)}
          </p>
        ) : graph.data === undefined ? (
          <p className="t3 text-sm">{t("loading")}</p>
        ) : (
          <GraphSvg
            workspaceId={workspaceId}
            card={card}
            graph={graph.data}
            onOpen={open}
          />
        )}
      </div>
      <div className="card card-pad flex flex-col gap-3">
        <h2 className="text-sm font-semibold">{t("card.linksTitle")}</h2>
        <p className="t2 text-[13px] leading-relaxed">
          {t("card.linksHint", { name: card.name })}
        </p>
      </div>
    </div>
  );
}
