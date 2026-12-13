import {
  type AgentAppearance,
  catPalette,
  randomAppearance,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import type { CatKind } from "./cat.ts";
import { CatAvatar } from "./cat-avatar.tsx";
import { type Trait, traitValues } from "./cat-labels.ts";

type Change = (appearance: AgentAppearance) => void;
type Look = { seed: string; kind: CatKind; appearance: AgentAppearance };

const groups = [
  { id: "coat", traits: ["tone", "pattern"] },
  { id: "face", traits: ["eyes", "mood"] },
  { id: "accessories", traits: ["head", "face", "neck"] },
] as const satisfies { id: string; traits: Trait[] }[];

const option =
  "flex flex-col items-center gap-1 rounded-sm border p-1.5 text-xs transition-colors";
const chosen = "border-line-2 bg-hover font-semibold";
const other = "border-line bg-raised hover:bg-hover";

/** One colour per swatch, for the coat or for the accessories. */
function Swatches({
  label,
  value,
  color,
  onChange,
}: {
  label: string;
  value: number;
  color: (hue: number) => string;
  onChange: (hue: number) => void;
}) {
  const { t } = useTranslation("avatar");
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid grid-cols-[repeat(11,minmax(0,2.75rem))] gap-2">
        {catPalette.map((entry) => (
          <button
            key={entry.hue}
            type="button"
            title={t(`colors.${entry.color}`)}
            aria-label={t(`colors.${entry.color}`)}
            aria-pressed={value === entry.hue}
            onClick={() => onChange(entry.hue)}
            className={cn(
              "aspect-square w-full rounded-sm border-2",
              value === entry.hue ? "border-ink" : "border-transparent",
            )}
            style={{ backgroundColor: color(entry.hue) }}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Each choice drawn on the cat as it is now, wearing that choice. */
function TraitPreviews({
  trait,
  look,
  onChange,
}: {
  trait: Trait;
  look: Look;
  onChange: Change;
}) {
  const { t } = useTranslation("avatar");
  const names: Record<string, string> = t(`traits.${trait}.values`, {
    returnObjects: true,
  });
  const current = look.appearance[trait];
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-semibold">
        {t(`traits.${trait}.label`)}
      </legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2">
        {traitValues[trait].map((value: string) => {
          const appearance = { ...look.appearance, [trait]: value };
          return (
            <button
              key={value}
              type="button"
              aria-pressed={current === value}
              onClick={() => onChange(appearance)}
              className={cn(option, current === value ? chosen : other)}
            >
              <CatAvatar {...look} appearance={appearance} size={48} still />
              {names[value]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Dresses a cat: used for one's own and for one's agents. Every choice
 * shows at once, no tabs: the studio takes the screen's width. */
export function CatStudio({
  seed,
  kind,
  appearance,
  onChange,
}: Look & { onChange: Change }) {
  const { t } = useTranslation("avatar");
  const look = { seed, kind, appearance };
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(14rem,20rem)_minmax(0,1fr)]">
      <div className="flex flex-col items-center gap-4 rounded-lg border border-line bg-raised p-6 lg:sticky lg:top-4">
        <CatAvatar {...look} size={176} />
        <div className="flex items-end gap-4">
          <CatAvatar {...look} size={48} />
          <CatAvatar {...look} size={32} />
          <CatAvatar {...look} size={20} />
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => onChange(randomAppearance())}
        >
          {t("random")}
        </Button>
      </div>
      <div className="flex min-w-0 flex-col gap-10">
        {groups.map((group) => (
          <section key={group.id} className="flex flex-col gap-5">
            <h3 className="border-b border-line pb-1 text-lg font-semibold">
              {t(`groups.${group.id}`)}
            </h3>
            {group.id === "coat" ? (
              <Swatches
                label={t("coatColor")}
                value={appearance.hue}
                color={(hue) => `oklch(.72 .14 ${hue})`}
                onChange={(hue) => onChange({ ...appearance, hue })}
              />
            ) : null}
            <div className="grid gap-6 xl:grid-cols-2">
              {group.traits.map((trait) => (
                <TraitPreviews
                  key={trait}
                  trait={trait}
                  look={look}
                  onChange={onChange}
                />
              ))}
            </div>
            {group.id === "accessories" ? (
              <Swatches
                label={t("accessoryColor")}
                value={appearance.accent}
                color={(hue) => `oklch(.62 .18 ${hue})`}
                onChange={(accent) => onChange({ ...appearance, accent })}
              />
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}
