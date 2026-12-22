import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import {
  initials,
  type Link,
  type Placed,
  type Shape,
} from "./knowledge-layout.ts";

/** The four families a reader can show or hide on the map. */
export const families = ["person", "company", "file", "value"] as const;
export type Family = (typeof families)[number];

export function familyOf(shape: Shape): Family {
  if (shape === "self" || shape === "person") return "person";
  if (shape === "company" || shape === "file") return shape;
  return "value";
}

const icons: Partial<Record<Shape, string>> = {
  address: "M4 11l8-7 8 7v9h-5v-6h-6v6H4z",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  email: "M4 6h16v12H4zM4 7l8 6 8-6",
};
const hash = "M9 4L7 20M17 4l-2 16M4 9h16M3 15h16";

/** How a link reads: its role, or what the two points share, and how sure it is. */
export function linkText(edge: Link, t: TFunction<"rooms">) {
  const base =
    edge.label ??
    (edge.kind === "relation"
      ? (edge.evidence.split(" · ")[0] ?? edge.evidence)
      : t(`library.knowledge.${edge.kind}`));
  return edge.confirmed
    ? base
    : t("library.links.guess", { text: base, confidence: edge.confidence });
}

export function PointMark({
  point,
  small = false,
}: {
  point: Pick<Placed, "label" | "shape">;
  small?: boolean;
}) {
  const family = familyOf(point.shape);
  if (family === "file")
    return (
      <span
        aria-hidden="true"
        className={cn(
          "block flex-none rounded-[4px] bg-[repeating-linear-gradient(180deg,var(--ink)_0_5px,var(--ink-3)_5px_6px)]",
          small ? "h-6 w-5" : "h-[30px] w-6",
        )}
      />
    );
  if (family === "value")
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-3.5 flex-none fill-none stroke-current stroke-[1.8]"
      >
        <path d={icons[point.shape] ?? hash} />
      </svg>
    );
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center font-semibold",
        small ? "size-7 text-[11px]" : "size-10 text-[13px]",
        family === "company"
          ? "rounded-[10px] border border-line-2 bg-raised"
          : "rounded-full border border-accent/40 bg-accent-soft",
        point.shape === "self" && "bg-raised ring-2 ring-accent",
      )}
    >
      {initials(point.label)}
    </span>
  );
}

/** Half a mark's height: the mark, not the mark and its name, sits where links meet. */
function markHalf(shape: Shape) {
  const family = familyOf(shape);
  if (family === "file") return 15;
  if (family === "value") return 13;
  return 20;
}

/** One point of the map: its mark, and its name always written under it. */
export function KnowledgePoint({
  point,
  selected,
  dim,
  household,
  onSelect,
}: {
  point: Placed;
  selected: boolean;
  dim: boolean;
  household: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation("rooms");
  const value = familyOf(point.shape) === "value";
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={point.label}
      onClick={onSelect}
      className={cn(
        "absolute flex -translate-x-1/2 flex-col items-center gap-1.5 transition-opacity duration-200",
        dim && "opacity-20",
      )}
      style={{ left: point.x, top: point.y - markHalf(point.shape) }}
    >
      {value ? (
        <span
          className={cn(
            "flex h-[26px] max-w-[220px] items-center gap-1.5 rounded-full bg-accent-soft px-2.5 text-[13px] text-accent",
            selected && "ring-2 ring-accent ring-offset-2 ring-offset-bg",
          )}
        >
          <PointMark point={point} />
          <span className="truncate">
            {household
              ? t("library.links.household", { label: point.label })
              : point.label}
          </span>
        </span>
      ) : (
        <>
          <span
            className={cn(
              "rounded-full",
              selected && "ring-2 ring-accent ring-offset-4 ring-offset-bg",
            )}
          >
            <PointMark point={point} />
          </span>
          <span
            className={cn(
              "line-clamp-2 max-w-[132px] rounded-md bg-bg/70 px-1.5 text-center text-xs leading-tight",
              point.kind === "file" ? "text-ink-2" : "font-medium text-ink",
            )}
          >
            {point.label}
          </span>
        </>
      )}
    </button>
  );
}
