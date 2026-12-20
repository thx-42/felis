import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { Link, Placed } from "./knowledge-layout.ts";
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
    <div
      className="pop absolute bottom-4 right-4 flex flex-col p-1"
      role="toolbar"
      aria-label={t("library.links.zoom")}
    >
      <button
        type="button"
        className="icon-btn"
        aria-label={t("library.links.zoomIn")}
        onClick={() => by(1.4)}
      >
        +
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("library.links.zoomOut")}
        onClick={() => by(1 / 1.4)}
      >
        −
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("library.links.fit")}
        onClick={fit}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-3.5 fill-none stroke-current stroke-[1.8]"
        >
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>
    </div>
  );
}

export function Edges({
  edges,
  byId,
  focus,
  lit,
}: {
  edges: Link[];
  byId: Map<string, Placed>;
  focus: string;
  lit: Set<string> | null;
}) {
  const { t } = useTranslation("rooms");
  const on = (e: Link) => lit === null || (lit.has(e.from) && lit.has(e.to));
  const near = (e: Link) =>
    focus !== "" && (e.from === focus || e.to === focus);
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute left-0 top-0 overflow-visible"
        width="1"
        height="1"
      >
        {edges.map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) return null;
          return (
            <line
              key={`${e.from}>${e.to}>${e.kind}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              vectorEffect="non-scaling-stroke"
              strokeWidth={near(e) ? 2 : 1.5}
              strokeDasharray={e.confirmed ? undefined : "5 4"}
              opacity={on(e) ? 1 : 0.15}
              className={cn(
                !e.confirmed
                  ? "stroke-warn"
                  : near(e)
                    ? "stroke-accent"
                    : "stroke-line-2",
              )}
            />
          );
        })}
      </svg>
      {edges
        .filter((e) => (focus ? near(e) : !e.confirmed))
        .map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) return null;
          return (
            <span
              key={`label:${e.from}>${e.to}>${e.kind}`}
              className={cn(
                "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-surface px-2 py-0.5 text-[11px]",
                e.confirmed
                  ? "border-line-2 text-ink-2"
                  : "border-warn/40 text-warn",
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
    <div className="card absolute bottom-4 left-4 flex gap-4 px-3 py-2.5 text-xs text-ink-2 max-md:hidden">
      <span className="flex items-center gap-1.5">
        <span className="w-[22px] border-t-[1.5px] border-line-2" />
        {t("library.links.sure")}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-[22px] border-t-[1.5px] border-dashed border-warn" />
        {t("library.links.toConfirm")}
      </span>
    </div>
  );
}
