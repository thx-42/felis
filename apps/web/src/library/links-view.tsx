import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { DiscoveriesPanel } from "./discoveries-panel.tsx";
import type { MapView } from "./knowledge-layout.ts";
import { type Family, families, familyIcon } from "./knowledge-point.tsx";
import { PointCard } from "./knowledge-point-card.tsx";
import { useKnowledge } from "./knowledge-queries.ts";

const KnowledgeMap = lazy(() => import("./knowledge-map.tsx"));

/** What is on the map, and how it is gathered. */
function Filters({
  shown,
  view,
  onToggle,
  onView,
}: {
  shown: Set<Family>;
  view: MapView;
  onToggle: (family: Family) => void;
  onView: (view: MapView) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-chips">
      {families.map((family) => (
        <button
          key={family}
          type="button"
          aria-pressed={shown.has(family)}
          className={cn(shown.has(family) && "m-on")}
          onClick={() => onToggle(family)}
        >
          <Icon name={familyIcon[family]} />
          {t(`library.links.families.${family}`)}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={view === "circles"}
        className={cn(view === "circles" && "m-on")}
        onClick={() => onView(view === "circles" ? "links" : "circles")}
      >
        <Icon name="frame" />
        {t("library.links.views.circles")}
      </button>
    </div>
  );
}

function toggled(shown: Set<Family>, family: Family): Set<Family> {
  const next = new Set(shown);
  if (!next.delete(family)) next.add(family);
  return next;
}

/** Shared addresses and numbers crowd a large map: they wait to be asked for. */
function familiesAtFirst(points: number, path: string | undefined) {
  const all = path !== undefined || points <= 40;
  return new Set(families.filter((family) => all || family !== "value"));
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
  const [picked, setShown] = useState<Set<Family>>();
  const [view, setView] = useState<MapView>("links");
  const graph = query.data;
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (!graph) return <p className="m-emp">{t("common:loading")}</p>;
  const shown = picked ?? familiesAtFirst(graph.nodes.length, path);
  const noticed = path ? null : <DiscoveriesPanel workspaceId={workspaceId} />;
  if (graph.edges.length === 0)
    return (
      <>
        <p className="m-emp">{t("library.knowledge.empty")}</p>
        {noticed}
      </>
    );
  const map = (
    <Suspense fallback={<div className="m-map" />}>
      <KnowledgeMap
        graph={graph}
        focus={focus}
        onFocus={setFocus}
        shown={shown}
        query={search}
        view={view}
      />
    </Suspense>
  );
  const card = focus ? (
    <PointCard
      workspaceId={workspaceId}
      id={focus}
      graph={graph}
      onFocus={setFocus}
    />
  ) : (
    noticed
  );
  if (path) return [map, card];
  return (
    <>
      <SearchField
        placeholder={t("library.links.searchHint")}
        value={search}
        onChange={setSearch}
      />
      <Filters
        shown={shown}
        view={view}
        onToggle={(family) => setShown(toggled(shown, family))}
        onView={setView}
      />
      <div className="m-lkv">
        {map}
        <div>{card}</div>
      </div>
    </>
  );
}
