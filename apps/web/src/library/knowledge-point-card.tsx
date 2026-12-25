import type { Knowledge } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, IconTile } from "../kit/bits.tsx";
import { RowButton } from "../kit/row.tsx";
import { usePersonCard } from "../people/people-queries.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";
import type { Axis } from "./knowledge-axes.ts";
import { neighborhood, shapeOf } from "./knowledge-layout.ts";
import { shapeIcon } from "./knowledge-point.tsx";
import { useRefreshKnowledge } from "./knowledge-queries.ts";

/** Three facts at most, the ones to check first, each true or false in place. */
function TopFacts({ workspaceId, id }: { workspaceId: string; id: string }) {
  const card = usePersonCard(workspaceId, id).data;
  const client = useQueryClient();
  const refresh = useRefreshKnowledge(workspaceId);
  const { waiting, choose, undo, error } = useUndoable(async (factId, yes) => {
    await verify(workspaceId, { kind: "fact", id: factId, cardId: id }, yes);
    await client.invalidateQueries({ queryKey: ["people-cards", workspaceId] });
    await refresh();
  });
  if (!card) return null;
  const facts = [...card.facts]
    .sort((a, b) => Number(a.confirmed) - Number(b.confirmed))
    .slice(0, 3);
  return (
    <div className="py-2">
      {facts.map((fact) => (
        <div key={fact.id} className="m-fact">
          <span className="truncate">{fact.key}</span>
          <b className={fact.confirmed ? "truncate" : "truncate text-warn"}>
            {fact.value}
          </b>
          {fact.confirmed ? null : (
            <YesNo
              name={`${card.name} · ${fact.key}`}
              waiting={waiting[fact.id]}
              onChoose={(yes) => choose(fact.id, yes)}
              onUndo={() => undo(fact.id)}
            />
          )}
        </div>
      ))}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </div>
  );
}

const atFirst = 8;

/** What one point is tied to: people and companies first, the closest at the top. */
function tiedTo(graph: Knowledge, axes: Axis[], id: string) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const ties = new Map<string, number>();
  for (const axis of axes)
    if (axis.from === id || axis.to === id)
      ties.set(axis.from === id ? axis.to : axis.from, axis.files);
  for (const near of neighborhood(graph.edges, id))
    if (near !== id && !ties.has(near)) ties.set(near, 0);
  return [...ties].flatMap(([other, files]) => {
    const node = byId.get(other);
    return node ? [{ node, files }] : [];
  });
}

/** The chosen point: who or what it is, a few facts, and what it is linked to. */
export function PointCard({
  workspaceId,
  id,
  graph,
  axes,
  onFocus,
}: {
  workspaceId: string;
  id: string;
  graph: Knowledge;
  axes: Axis[];
  onFocus: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [all, setAll] = useState(false);
  const point = graph.nodes.find((node) => node.id === id);
  if (point === undefined) return null;
  const others = tiedTo(graph, axes, id);
  const circle = graph.circles.find((c) => c.id === point.circleId)?.name;
  const params = { workspaceId };
  return (
    <section aria-label={point.label} className="m-pan">
      <div className="m-flx">
        <span className="m-gr min-w-0">
          <h3 className="wrap-anywhere">{point.label}</h3>
          <p>
            {[circle, t("library.links.linkCount", { count: others.length })]
              .filter(Boolean)
              .join(", ")}
          </p>
        </span>
        {point.kind === "file" ? (
          <RouterLink
            className="m-bt no-underline"
            params={params}
            to="/w/$workspaceId/library"
            search={{ tab: "files", file: id }}
          >
            {t("library.links.open")}
          </RouterLink>
        ) : point.kind === "value" ? null : (
          <RouterLink
            className="m-bt no-underline"
            params={params}
            to="/w/$workspaceId/people"
            search={{ card: id }}
          >
            {t("library.links.open")}
          </RouterLink>
        )}
        <IconButton
          name="x"
          label={t("library.links.close")}
          onClick={() => onFocus("")}
        />
      </div>
      {point.kind === "person" || point.kind === "company" ? (
        <TopFacts workspaceId={workspaceId} id={id} />
      ) : null}
      {others.slice(0, all ? undefined : atFirst).map(({ node, files }) => (
        <RowButton
          key={node.id}
          lead={<IconTile name={shapeIcon(shapeOf(node, graph.edges))} />}
          title={node.label}
          text={
            files ? t("library.links.together", { count: files }) : undefined
          }
          onClick={() => onFocus(node.id)}
        />
      ))}
      {!all && others.length > atFirst ? (
        <button type="button" className="m-qmore" onClick={() => setAll(true)}>
          {t("library.files.showMore", { remaining: others.length - atFirst })}
        </button>
      ) : null}
    </section>
  );
}
