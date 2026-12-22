import type { Knowledge } from "@felis/shared";
import { select } from "d3-selection";
import { type ZoomTransform, zoom, zoomIdentity } from "d3-zoom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fold,
  type Link,
  layout,
  type MapView,
  neighborhood,
  type Placed,
  uniqueLinks,
} from "./knowledge-layout.ts";
import { Edges, Legend, Zones, ZoomControls } from "./knowledge-map-parts.tsx";
import { type Family, familyOf, KnowledgePoint } from "./knowledge-point.tsx";
import { PointCard } from "./knowledge-point-card.tsx";

type Props = {
  workspaceId: string;
  graph: Knowledge;
  focus: string;
  onFocus: (id: string) => void;
  shown: Set<Family>;
  query: string;
  view: MapView;
};

/** Which points stay lit: around the chosen one, or those the search finds. */
function litPoints(
  edges: Link[],
  points: Placed[],
  focus: string,
  query: string,
) {
  if (focus) return neighborhood(edges, focus);
  const wanted = fold(query.trim());
  if (!wanted) return null;
  return new Set(
    points.filter((p) => fold(p.label).includes(wanted)).map((p) => p.id),
  );
}

function households(points: Placed[], edges: Link[]) {
  const people = new Set(
    points.filter((p) => familyOf(p.shape) === "person").map((p) => p.id),
  );
  return new Set(
    points
      .filter(
        (p) =>
          p.shape === "address" &&
          [...neighborhood(edges, p.id)].some((id) => people.has(id)),
      )
      .map((p) => p.id),
  );
}

function useZoom(
  box: React.RefObject<HTMLDivElement | null>,
  points: Placed[],
) {
  const [view, setView] = useState<ZoomTransform>(zoomIdentity);
  const zoomer = useMemo(
    () =>
      zoom<HTMLDivElement, unknown>()
        .scaleExtent([0.2, 3])
        .on("zoom", (event: { transform: ZoomTransform }) =>
          setView(event.transform),
        ),
    [],
  );
  const fit = useCallback(() => {
    const element = box.current;
    if (!element || !points.length) return;
    const { clientWidth: width, clientHeight: height } = element;
    if (!width || !height) return;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    const scale = Math.min(
      1.2,
      width / (right - left + 220),
      height / (bottom - top + 200),
    );
    const x = width / 2 - ((left + right) / 2) * scale;
    const y = height / 2 - ((top + bottom) / 2) * scale;
    select(element).call(
      zoomer.transform,
      zoomIdentity.translate(x, y).scale(scale),
    );
  }, [box, points, zoomer]);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const selection = select(element);
    selection.call(zoomer).on("dblclick.zoom", null);
    fit();
    return () => {
      selection.on(".zoom", null);
    };
  }, [box, zoomer, fit]);
  const by = (factor: number) => {
    if (box.current) select(box.current).call(zoomer.scaleBy, factor);
  };
  return { transform: view, fit, by };
}

export default function KnowledgeMap(props: Props) {
  const { graph, focus, onFocus, shown, query, view } = props;
  const all = useMemo(() => layout(graph, view), [graph, view]);
  const points = all.filter((p) => shown.has(familyOf(p.shape)));
  const ids = new Set(points.map((p) => p.id));
  const byId = new Map(points.map((p) => [p.id, p]));
  const edges = uniqueLinks(
    graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)),
  );
  const lit = litPoints(edges, points, focus, query);
  const homes = households(points, edges);
  const box = useRef<HTMLDivElement>(null);
  const { transform, fit, by } = useZoom(box, all);
  useBlur(box, onFocus);
  const chosen = byId.get(focus);
  const [cardX, cardY] = chosen
    ? transform.apply([chosen.x, chosen.y])
    : [0, 0];
  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-grab touch-none overflow-hidden bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] bg-[length:22px_22px] active:cursor-grabbing"
    >
      <div
        key={view}
        className="absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate(${transform.x}px,${transform.y}px) scale(${transform.k})`,
        }}
      >
        {view === "circles" ? (
          <Zones circles={graph.circles} points={points} />
        ) : (
          <Halos homes={homes} byId={byId} />
        )}
        <Edges edges={edges} byId={byId} focus={focus} lit={lit} />
        {points.map((p) => (
          <KnowledgePoint
            key={p.id}
            point={p}
            selected={p.id === focus}
            dim={lit !== null && !lit.has(p.id)}
            household={homes.has(p.id)}
            onSelect={() => onFocus(p.id)}
          />
        ))}
      </div>
      {chosen ? (
        <PointCard
          workspaceId={props.workspaceId}
          point={chosen}
          graph={graph}
          x={cardX}
          y={cardY}
          onFocus={onFocus}
        />
      ) : null}
      <Legend />
      <ZoomControls by={by} fit={fit} />
    </div>
  );
}

/** A click on the empty map, or Escape, lets go of the chosen point. */
function useBlur(
  box: React.RefObject<HTMLDivElement | null>,
  onFocus: (id: string) => void,
) {
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const blur = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest("button, a, section"))
        onFocus("");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onFocus("");
    };
    element.addEventListener("click", blur);
    document.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("click", blur);
      document.removeEventListener("keydown", onKey);
    };
  }, [box, onFocus]);
}

function Halos({
  homes,
  byId,
}: {
  homes: Set<string>;
  byId: Map<string, Placed>;
}) {
  return [...homes].map((id) => {
    const p = byId.get(id);
    return p ? (
      <span
        key={id}
        className="fade fade-radial o-15 pointer-events-none [--fade:var(--accent)]"
        style={{ left: p.x - 240, top: p.y - 240 }}
      />
    ) : null;
  });
}
