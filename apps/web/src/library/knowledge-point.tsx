import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { Icon, type IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import type { Axis } from "./knowledge-axes.ts";
import type { Link, Placed, Shape } from "./knowledge-layout.ts";

/** The four families a reader can show or hide on the map. */
export const families = ["person", "company", "file", "value"] as const;
export type Family = (typeof families)[number];

export function familyOf(shape: Shape): Family {
  if (shape === "self" || shape === "person") return "person";
  if (shape === "company" || shape === "file") return shape;
  return "value";
}

const icons: Partial<Record<Shape, IconName>> = {
  file: "file",
  company: "biz",
  self: "ppl",
  person: "ppl",
  address: "pin",
  phone: "phone",
  email: "msg",
};
export const hues: Record<Family, number> = {
  person: 275,
  company: 50,
  file: 200,
  value: 140,
};
export const familyIcon: Record<Family, IconName> = {
  person: "ppl",
  company: "biz",
  file: "file",
  value: "pin",
};
export const shapeIcon = (shape: Shape): IconName => icons[shape] ?? "hash";

/** How a link reads: its role, or what the two points share, and how sure it is. */
export function linkText(edge: Link | Axis, t: TFunction<"rooms">) {
  if ("files" in edge && edge.files > 0)
    return t("library.links.together", { count: edge.files });
  const base =
    edge.label ??
    (edge.kind === "relation"
      ? (edge.evidence.split(" · ")[0] ?? edge.evidence)
      : t(`library.knowledge.${edge.kind}`));
  return edge.confirmed
    ? base
    : t("library.links.guess", { text: base, confidence: edge.confidence });
}

/** Half the mark's height: the mark, not the mark and its name, sits where links meet. */
const markHalf = 21;

/** One point of the map: its mark, and its name always written under it. */
export function KnowledgePoint({
  point,
  selected,
  dim,
  household,
  icon,
  tiny = false,
  onSelect,
}: {
  point: Placed;
  selected: boolean;
  dim: boolean;
  household: boolean;
  icon?: IconName | undefined;
  /** Only a dot: its name waits for the pointer. */
  tiny?: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation("rooms");
  const family = familyOf(point.shape);
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={point.label}
      onClick={onSelect}
      className={cn(
        "m-nd m-pt",
        family === "person" && "m-p",
        selected && "m-on",
        tiny && "m-tiny",
        dim && "m-off",
      )}
      style={{
        ...skin({ h: hues[family] }),
        left: point.x,
        top: point.y - markHalf,
      }}
    >
      <span>
        <Icon name={icon ?? shapeIcon(point.shape)} />
      </span>
      <span className="line-clamp-2">
        {household
          ? t("library.links.household", { label: point.label })
          : point.label}
      </span>
    </button>
  );
}
