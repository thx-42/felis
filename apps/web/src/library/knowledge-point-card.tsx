import type { Knowledge } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { IconButton, IconTile } from "../kit/bits.tsx";
import { RowButton } from "../kit/row.tsx";
import { usePersonCard } from "../people/people-queries.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";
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

/** The chosen point: who or what it is, a few facts, and what it is linked to. */
export function PointCard({
  workspaceId,
  id,
  graph,
  onFocus,
}: {
  workspaceId: string;
  id: string;
  graph: Knowledge;
  onFocus: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const point = graph.nodes.find((node) => node.id === id);
  if (point === undefined) return null;
  const near = neighborhood(graph.edges, id);
  const others = graph.nodes.filter(
    (node) => node.id !== id && near.has(node.id),
  );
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
      {others.map((node) => (
        <RowButton
          key={node.id}
          lead={<IconTile name={shapeIcon(shapeOf(node, graph.edges))} />}
          title={node.label}
          onClick={() => onFocus(node.id)}
        />
      ))}
    </section>
  );
}
