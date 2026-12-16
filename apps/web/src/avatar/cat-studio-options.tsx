import type { AgentAppearance } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CatAvatar } from "./cat-avatar.tsx";
import type { Trait } from "./cat-labels.ts";
import type { StudioProps } from "./cat-studio-types.ts";
import "./cat-studio-options.css";

const additions = new Set([
  "beanie",
  "beret",
  "halo",
  "cap",
  "hearts",
  "headset",
  "eyepatch",
  "scarf",
  "bandana",
  "tie",
]);
function previewOf(
  next: AgentAppearance,
  trait: Trait | "accent" | "hue",
): AgentAppearance {
  if (trait === "eyes") return { ...next, mood: "neutral", face: "none" };
  if (
    trait === "mood" &&
    ["sunglasses", "hearts", "eyepatch"].includes(next.face)
  )
    return { ...next, face: "none" };
  if (
    trait === "accent" &&
    next.head === "none" &&
    next.neck === "none" &&
    next.face === "none"
  )
    return { ...next, neck: "bowtie" };
  return next;
}

export function TraitChoices({
  trait,
  appearance,
  seed,
  kind,
  values,
  onChange,
  columns,
  collection,
}: StudioProps & {
  trait: Trait;
  values: readonly string[];
  columns?: "compact" | "wide";
  collection?: boolean;
}) {
  const { t } = useTranslation("avatar");
  const names: Record<string, string> = t(`traits.${trait}.values`, {
    returnObjects: true,
  });
  return (
    <fieldset className="cat-studio-fieldset">
      <legend>{t(`traits.${trait}.label`)}</legend>
      <div
        className={cn(
          "cat-studio-options",
          columns === "wide" && "is-wide",
          trait === "mood" && "is-moods",
        )}
      >
        {values.map((value) => {
          const next = { ...appearance, [trait]: value };
          const selected = appearance[trait] === value;
          return (
            <button
              key={value}
              type="button"
              className={cn("cat-studio-choice", selected && "is-selected")}
              aria-label={names[value]}
              aria-pressed={selected}
              onClick={() => onChange(next)}
            >
              {collection && additions.has(value) && (
                <span
                  className="cat-studio-new"
                  title={t("studio.new")}
                  aria-hidden="true"
                >
                  +
                </span>
              )}
              <CatAvatar
                seed={seed}
                kind={kind}
                appearance={previewOf(next, trait)}
                size={columns === "wide" ? 72 : 60}
                still
              />
              <span>{names[value]}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function PaletteChoices({
  appearance,
  seed,
  kind,
  trait,
  label,
  colors,
  value,
  onChange,
}: StudioProps & {
  trait: "hue" | "accent" | "eyes";
  label: string;
  colors: readonly { label: string; value: number | string }[];
  value: number | string;
}) {
  const minimal = appearance.style === "minimal";
  return (
    <fieldset className="cat-studio-fieldset">
      <legend>{label}</legend>
      <div className="cat-studio-swatches">
        {colors.map((color) => {
          const next: AgentAppearance = minimal
            ? {
                ...appearance,
                tone: color.value === "black" ? "black" : "bright",
                hue:
                  typeof color.value === "number"
                    ? color.value
                    : appearance.hue,
              }
            : { ...appearance, [trait]: color.value };
          const selected =
            (minimal && appearance.tone === "black" ? "black" : value) ===
            color.value;
          return (
            <button
              type="button"
              key={color.value}
              className={cn("cat-studio-swatch", selected && "is-selected")}
              aria-label={color.label}
              aria-pressed={selected}
              title={color.label}
              onClick={() => onChange(next)}
            >
              <CatAvatar
                seed={seed}
                kind={kind}
                appearance={previewOf(next, trait)}
                size={56}
                still
              />
              <span className="cat-studio-swatch-label">{color.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
