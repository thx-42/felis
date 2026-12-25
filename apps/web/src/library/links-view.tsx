import type { Knowledge } from "@felis/shared";
import { lazy, type ReactNode, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SearchField } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { DiscoveriesPanel } from "./discoveries-panel.tsx";
import { axesOf, overview } from "./knowledge-axes.ts";
import type { MapView } from "./knowledge-layout.ts";
import { type Family, families, familyIcon } from "./knowledge-point.tsx";
import { PointCard } from "./knowledge-point-card.tsx";
import { useKnowledge, useRebuildKnowledge } from "./knowledge-queries.ts";

const KnowledgeMap = lazy(() => import("./knowledge-map.tsx"));

/** What is on the map, and how it is gathered. */
function Filters({
  shown,
  view,
  onToggle,
  onView,
  aside,
}: {
  shown: Set<Family>;
  view: MapView;
  onToggle: (family: Family) => void;
  onView: (view: MapView) => void;
  aside: ReactNode;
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
      {aside}
    </div>
  );
}

/** Everything read again and tied again, for whoever finds a link missing. */
function Rebuild({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const rebuild = useRebuildKnowledge(workspaceId);
  return (
    <>
      <button
        type="button"
        className="ml-auto"
        title={t("library.links.rebuildHint")}
        disabled={rebuild.isPending}
        onClick={() => rebuild.mutate()}
      >
        <Icon name="undo" />
        {t("library.links.rebuild")}
      </button>
      {rebuild.error ? (
        <p role="alert" className="text-danger">
          {errorText(rebuild.error)}
        </p>
      ) : null}
    </>
  );
}

function toggled(shown: Set<Family>, family: Family): Set<Family> {
  const next = new Set(shown);
  if (!next.delete(family)) next.add(family);
  return next;
}

/** Files, addresses and numbers crowd a large map: they wait to be asked for. */
function familiesAtFirst(points: number, path: string | undefined) {
  const all = path !== undefined || points <= 40;
  return new Set(
    families.filter(
      (family) => all || family === "person" || family === "company",
    ),
  );
}

/** What the map draws of the links, and which families are on it. */
function useDrawn(
  graph: Knowledge | undefined,
  picked: Set<Family> | undefined,
  path: string | undefined,
) {
  const count = graph?.nodes.length ?? 0;
  const shown = useMemo(
    () => picked ?? familiesAtFirst(count, path),
    [picked, count, path],
  );
  const axes = useMemo(() => (graph ? axesOf(graph) : []), [graph]);
  // Without its files, the map says who goes with whom and nothing more.
  const major = path === undefined && !shown.has("file");
  const drawn = useMemo(
    () => (graph && major ? overview(graph, axes, shown) : graph),
    [graph, major, axes, shown],
  );
  return { shown, axes, major, drawn };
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
  const { shown, axes, major, drawn } = useDrawn(graph, picked, path);
  if (query.error) return <p role="alert">{errorText(query.error)}</p>;
  if (!graph || !drawn) return <p className="m-emp">{t("common:loading")}</p>;
  const noticed = path ? null : (
    <DiscoveriesPanel workspaceId={workspaceId} graph={graph} />
  );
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
        graph={drawn}
        axes={major ? axes : undefined}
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
      key={focus}
      workspaceId={workspaceId}
      id={focus}
      graph={graph}
      axes={axes}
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
        aside={<Rebuild workspaceId={workspaceId} />}
      />
      <div className="m-lkv">
        {map}
        <div>{card}</div>
      </div>
    </>
  );
}
