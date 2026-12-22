import type { Knowledge } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { usePersonCard } from "../people/people-queries.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";
import type { Placed } from "./knowledge-layout.ts";
import { familyOf, PointMark } from "./knowledge-point.tsx";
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
    <div className="flex flex-col gap-1.5">
      {facts.map((fact) => (
        <div key={fact.id} className="flex items-center gap-2 text-[13px]">
          <span className="t2 min-w-0 flex-1 truncate">{fact.key}</span>
          <span
            className={`max-w-[45%] truncate ${fact.confirmed ? "" : "text-warn"}`}
            title={fact.value}
          >
            {fact.value}
          </span>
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

/** The small card over a chosen point: who or what, its circle, a few facts, a way in. */
export function PointCard({
  workspaceId,
  point,
  graph,
  x,
  y,
  onFocus,
}: {
  workspaceId: string;
  point: Placed;
  graph: Knowledge;
  x: number;
  y: number;
  onFocus: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const family = familyOf(point.shape);
  const params = { workspaceId };
  const links = graph.edges.filter(
    (e) => e.from === point.id || e.to === point.id,
  ).length;
  const circle = graph.circles.find((c) => c.id === point.circleId)?.name;
  const place = {
    "--px": `min(${x + 36}px, calc(100% - 316px))`,
    "--py": `${Math.max(16, y - 40)}px`,
  } as CSSProperties;
  return (
    <section
      aria-label={point.label}
      className="pop fixed inset-x-2 bottom-2 z-10 flex cursor-auto flex-col gap-3 p-3.5 md:absolute md:inset-x-auto md:bottom-auto md:left-[var(--px)] md:top-[var(--py)] md:w-[300px]"
      style={place}
    >
      <div className="flex items-center gap-2.5">
        <PointMark point={point} small />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{point.label}</span>
          <span className="t3 truncate text-xs">
            {[circle, t("library.links.linkCount", { count: links })]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label={t("library.links.close")}
          onClick={() => onFocus("")}
        >
          ×
        </button>
      </div>
      {family === "person" || family === "company" ? (
        <TopFacts workspaceId={workspaceId} id={point.id} />
      ) : null}
      {family === "file" ? (
        <RouterLink
          className="btn btn-sm self-start no-underline"
          params={params}
          to="/w/$workspaceId/library"
          search={{ tab: "files", file: point.id }}
        >
          {t("library.links.openFile")}
        </RouterLink>
      ) : family !== "value" ? (
        <RouterLink
          className="btn btn-sm self-start no-underline"
          params={params}
          to="/w/$workspaceId/people"
          search={{ card: point.id }}
        >
          {t("library.links.openCard")}
        </RouterLink>
      ) : null}
    </section>
  );
}
