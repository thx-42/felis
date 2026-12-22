import type { Knowledge } from "@felis/shared";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { DiscoveriesPanel } from "./discoveries-panel.tsx";
import type { MapView } from "./knowledge-layout.ts";
import { type Family, families } from "./knowledge-point.tsx";
import { useKnowledge } from "./knowledge-queries.ts";

const KnowledgeMap = lazy(() => import("./knowledge-map.tsx"));

function familyCounts(graph: Knowledge): Record<Family, number> {
  const counts = { person: 0, company: 0, file: 0, value: 0 };
  for (const node of graph.nodes) counts[node.kind]++;
  return counts;
}

function Filters({
  counts,
  shown,
  onToggle,
  query,
  onQuery,
}: {
  counts: Record<Family, number>;
  shown: Set<Family>;
  onToggle: (family: Family) => void;
  query: string;
  onQuery: (query: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="pop absolute left-2 right-2 top-2 z-10 flex flex-col gap-2 p-2 md:left-4 md:right-auto md:top-4 md:w-[340px]">
      <label className="relative block">
        <span className="sr-only">{t("library.links.search")}</span>
        <input
          className="input h-9 w-full"
          type="search"
          value={query}
          placeholder={t("library.links.searchHint")}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {families.map((family) => (
          <button
            key={family}
            type="button"
            aria-pressed={shown.has(family)}
            className={`chip ${shown.has(family) ? "accent" : ""}`}
            onClick={() => onToggle(family)}
          >
            {t(`library.links.families.${family}`)}
            <span className="num t3">{counts[family]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ViewSwitch({
  view,
  onView,
}: {
  view: MapView;
  onView: (view: MapView) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div
      role="tablist"
      aria-label={t("library.links.viewLabel")}
      className="seg absolute left-1/2 top-4 z-10 -translate-x-1/2 max-md:top-[118px]"
    >
      {(["links", "circles"] as const).map((entry) => (
        <button
          key={entry}
          type="button"
          role="tab"
          aria-selected={view === entry}
          className={view === entry ? "on" : ""}
          onClick={() => onView(entry)}
        >
          {t(`library.links.views.${entry}`)}
        </button>
      ))}
    </div>
  );
}

/** The map of links, over the whole library or around one file (`path`). */
export function LinksView({
  workspaceId,
  path,
}: {
  workspaceId: string;
  path?: string;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const query = useKnowledge(workspaceId, path);
  const [focus, setFocus] = useState(path ?? "");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState<Set<Family>>(
    new Set(families.filter((family) => !!path || family !== "value")),
  );
  const [view, setView] = useState<MapView>("links");
  const toggle = (family: Family) => {
    const next = new Set(shown);
    if (next.has(family)) next.delete(family);
    else next.add(family);
    setShown(next);
  };
  const graph = query.data;
  if (query.error)
    return (
      <p role="alert" className="p-4">
        {errorText(query.error)}
      </p>
    );
  if (!graph) return <p className="t3 p-4">{t("common:loading")}</p>;
  if (graph.edges.length === 0)
    return (
      <div className="relative min-h-0 flex-1">
        <p className="t3 p-4">{t("library.knowledge.empty")}</p>
        {!path ? <DiscoveriesPanel workspaceId={workspaceId} /> : null}
      </div>
    );
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <Suspense fallback={<p className="t3 p-4">{t("common:loading")}</p>}>
        <KnowledgeMap
          workspaceId={workspaceId}
          graph={graph}
          focus={focus}
          onFocus={setFocus}
          shown={shown}
          query={search}
          view={view}
        />
      </Suspense>
      {path ? null : (
        <>
          <ViewSwitch view={view} onView={setView} />
          <Filters
            counts={familyCounts(graph)}
            shown={shown}
            onToggle={toggle}
            query={search}
            onQuery={setSearch}
          />
          <DiscoveriesPanel
            workspaceId={workspaceId}
            className={focus ? "max-md:hidden" : undefined}
          />
        </>
      )}
    </div>
  );
}
