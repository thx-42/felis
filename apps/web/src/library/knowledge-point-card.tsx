import type { Knowledge } from "@felis/shared";
import { Link as RouterLink } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { usePersonCard } from "../people/people-queries.ts";
import type { Placed } from "./knowledge-layout.ts";
import { familyOf, linkText, PointMark } from "./knowledge-point.tsx";

const fileName = (path: string) => path.split("/").at(-1) ?? path;

function CardFacts({ workspaceId, id }: { workspaceId: string; id: string }) {
  const { t } = useTranslation("rooms");
  const card = usePersonCard(workspaceId, id);
  const facts = card.data?.facts.slice(0, 6) ?? [];
  if (!facts.length) return null;
  return (
    <dl className="flex flex-col">
      {facts.map((fact) => (
        <div key={fact.id} className="flex gap-3 border-t border-line py-2">
          <dt className="t2 flex-1 text-[13px]">{fact.key}</dt>
          <dd className="flex max-w-[60%] flex-col gap-0.5 text-right">
            <span
              className={cn(
                "text-[13px] wrap-anywhere",
                !fact.confirmed && "text-warn",
              )}
            >
              {fact.value}
            </span>
            <span className="t3 text-[11px] wrap-anywhere">
              {fact.confirmed
                ? fileName(fact.sourceDocPath ?? fact.source)
                : t("library.links.factGuess", {
                    source: fileName(fact.sourceDocPath ?? fact.source),
                  })}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Neighbors({
  point,
  graph,
  placed,
  onFocus,
}: {
  point: Placed;
  graph: Knowledge;
  placed: Placed[];
  onFocus: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const byId = new Map(placed.map((p) => [p.id, p]));
  const rows = graph.edges
    .filter((e) => e.from === point.id || e.to === point.id)
    .map((e) => ({
      edge: e,
      other: byId.get(e.from === point.id ? e.to : e.from),
    }))
    .slice(0, 8);
  return (
    <ul className="flex flex-col">
      {rows.map(({ edge, other }) =>
        other ? (
          <li key={`${edge.from}>${edge.to}>${edge.kind}`}>
            <button
              type="button"
              className="row w-full gap-2.5 px-1.5 py-1.5 text-left"
              onClick={() => onFocus(other.id)}
            >
              <PointMark point={other} small />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px]">{other.label}</span>
                <span
                  className={cn(
                    "truncate text-[11px]",
                    edge.confirmed ? "t3" : "text-warn",
                  )}
                >
                  {linkText(edge, t)}
                </span>
              </span>
            </button>
          </li>
        ) : null,
      )}
    </ul>
  );
}

/** The card over a chosen point: what is known, where it comes from, what it links to. */
export function PointCard({
  workspaceId,
  point,
  graph,
  placed,
  x,
  y,
  onFocus,
}: {
  workspaceId: string;
  point: Placed;
  graph: Knowledge;
  placed: Placed[];
  x: number;
  y: number;
  onFocus: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const family = familyOf(point.shape);
  const params = { workspaceId };
  const place = {
    "--px": `min(${x + 36}px, calc(100% - 346px))`,
    "--py": `${Math.max(16, y - 40)}px`,
  } as CSSProperties;
  return (
    <section
      aria-label={point.label}
      className="pop fixed inset-x-2 bottom-2 z-10 flex max-h-[60vh] cursor-auto flex-col gap-3 overflow-y-auto p-4 md:absolute md:inset-x-auto md:bottom-auto md:left-[var(--px)] md:top-[var(--py)] md:max-h-[calc(100%-32px)] md:w-[330px]"
      style={place}
    >
      <div className="flex items-center gap-3">
        <PointMark point={point} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold wrap-anywhere">{point.label}</span>
          <span className="t3 text-xs">
            {t(
              point.shape === "self"
                ? "library.links.you"
                : `library.links.family.${family}`,
            )}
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
        <CardFacts workspaceId={workspaceId} id={point.id} />
      ) : null}
      <Neighbors
        point={point}
        graph={graph}
        placed={placed}
        onFocus={onFocus}
      />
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
