import type { Knowledge } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import type { Axis } from "./knowledge-axes.ts";
import { edgeKey, type Link, type Placed } from "./knowledge-layout.ts";
import { linkText } from "./knowledge-point.tsx";

export function ZoomControls({
  by,
  fit,
}: {
  by: (factor: number) => void;
  fit: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-zoom" role="toolbar" aria-label={t("library.links.zoom")}>
      <button
        type="button"
        className="m-ig"
        aria-label={t("library.links.zoomIn")}
        onClick={() => by(1.4)}
      >
        +
      </button>
      <button
        type="button"
        className="m-ig"
        aria-label={t("library.links.zoomOut")}
        onClick={() => by(1 / 1.4)}
      >
        −
      </button>
      <button
        type="button"
        className="m-ig"
        aria-label={t("library.links.fit")}
        onClick={fit}
      >
        <Icon name="full" />
      </button>
    </div>
  );
}

/** The more two points share, the thicker their line. */
function lineWidth(edge: Link | Axis) {
  if (!("weight" in edge)) return undefined;
  return { strokeWidth: 1 + Math.min(4, Math.sqrt(edge.weight)) };
}

export function Edges({
  edges,
  byId,
  focus,
  lit,
  crowded,
}: {
  edges: Link[];
  byId: Map<string, Placed>;
  focus: string;
  lit: Set<string> | null;
  /** On a crowded map, the lines keep quiet: the card beside says what they are. */
  crowded: boolean;
}) {
  const { t } = useTranslation("rooms");
  const on = (e: Link) => lit === null || (lit.has(e.from) && lit.has(e.to));
  const near = (e: Link) =>
    focus !== "" && (e.from === focus || e.to === focus);
  const said = (e: Link) => {
    if (crowded) return false;
    return focus ? near(e) : !e.confirmed;
  };
  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width="1"
        height="1"
      >
        {edges.map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) return null;
          return (
            <line
              key={edgeKey(e)}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              style={lineWidth(e)}
              className={cn(
                !e.confirmed && "m-q",
                near(e) && "m-l",
                !on(e) && "opacity-15!",
              )}
            />
          );
        })}
      </svg>
      {edges.filter(said).map((e) => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b) return null;
        return (
          <span
            key={`label:${edgeKey(e)}`}
            className={cn(
              "m-tie pointer-events-none absolute whitespace-nowrap m-pc2",
              e.confirmed ? "text-ink-2" : "text-warn",
            )}
            style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}
          >
            {linkText(e, t)}
          </span>
        );
      })}
    </>
  );
}

export function Legend() {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-legend max-md:hidden">
      <span className="flex items-center gap-[5px]">
        <span className="w-[22px] border-t-[1.5px] border-line-2" />
        {t("library.links.sure")}
      </span>
      <span className="flex items-center gap-[5px]">
        <span className="w-[22px] border-t-[1.5px] border-dashed border-warn" />
        {t("library.links.toConfirm")}
      </span>
    </div>
  );
}

/** In the circles view: one rounded zone per circle around its cards. */
export function Zones({
  circles,
  points,
}: {
  circles: Knowledge["circles"];
  points: Placed[];
}) {
  return circles.map((circle) => {
    const inside = points.filter((p) => p.circleId === circle.id);
    if (!inside.length) return null;
    const xs = inside.map((p) => p.x);
    const ys = inside.map((p) => p.y);
    const left = Math.min(...xs) - 80;
    const top = Math.min(...ys) - 80;
    return (
      <div
        key={circle.id}
        className="pointer-events-none absolute overflow-hidden rounded-[28px] border border-line-2"
        style={{
          left,
          top,
          width: Math.max(...xs) + 80 - left,
          height: Math.max(...ys) + 70 - top,
        }}
      >
        <span className="fade fade-radial o-15 -left-32 -top-64 [--fade:var(--accent)]" />
        <span className="relative flex items-center gap-2 px-[21px] pt-[13px] font-semibold">
          {circle.name}
          <Pill>{inside.length}</Pill>
        </span>
      </div>
    );
  });
}
