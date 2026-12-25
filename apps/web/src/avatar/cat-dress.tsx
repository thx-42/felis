import { type AgentAppearance, randomAppearance } from "@felis/shared";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import type { CatKind } from "./cat.ts";
import { CatAvatar, CatPreview } from "./cat-avatar.tsx";
import {
  choicesOf,
  golden,
  isWorn,
  ownCoats,
  paints,
  type Worn,
  type Zone,
  zonesOf,
} from "./cat-studio-model.ts";

export type DressProps = {
  seed: string;
  kind: CatKind;
  appearance: AgentAppearance;
  onChange: (appearance: AgentAppearance) => void;
};

/** What one is dressing, and the way back from each change. */
export function useDress({ appearance, onChange }: DressProps) {
  const history = useRef<AgentAppearance[]>([]);
  const zones = zonesOf(appearance);
  const [wanted, setWanted] = useState<Zone>("head");
  const change = (next: AgentAppearance) => {
    if (JSON.stringify(next) === JSON.stringify(appearance)) return;
    history.current = [...history.current.slice(-29), appearance];
    onChange(next);
  };
  return {
    zones,
    zone: zones.includes(wanted) ? wanted : "style",
    setZone: setWanted,
    change,
    random() {
      const random = randomAppearance();
      change(
        appearance.style === "minimal"
          ? { ...appearance, hue: random.hue, tone: "bright" }
          : random,
      );
    },
    undo() {
      const previous = history.current.pop();
      if (previous) onChange(previous);
    },
    canUndo: history.current.length > 0,
  };
}

export type Dress = ReturnType<typeof useDress>;

/** The parts of the big cat one can touch, from the ears down. */
const spots = [
  { zone: "head", look: "m-a" },
  { zone: "face", look: "m-b2" },
  { zone: "mood", look: "m-c2" },
  { zone: "neck", look: "m-d2" },
] as const;

const group = (zone: Zone) =>
  zone === "style"
    ? "style"
    : zone === "presets"
      ? "studio.preset"
      : zone === "hue"
        ? "colors"
        : (`traits.${zone}.values` as const);

/** The cat in the middle, touched where one wants to change it; the choices around it. */
export function CatOrbit({
  seed,
  kind,
  appearance,
  dress,
}: DressProps & { dress: Dress }) {
  const { t } = useTranslation("avatar");
  const { zone, setZone, change } = dress;
  const choices = choicesOf(appearance, zone);
  const names: Record<string, string> = t(group(zone), { returnObjects: true });
  // Two choices sit left and right; more go round from the top.
  const start = choices.length === 2 ? Math.PI : -Math.PI / 2;
  return (
    <div className="m-ring">
      <div key={zone} className="m-orbt m-nw">
        <div className="m-bigc">
          <CatAvatar
            seed={seed}
            kind={kind}
            appearance={appearance}
            size={280}
          />
          {appearance.style === "minimal"
            ? null
            : spots.map((spot) => (
                <button
                  key={spot.zone}
                  type="button"
                  className={cn("m-hz", spot.look)}
                  aria-label={t("studio.touch", {
                    zone: t(`zones.${spot.zone}`),
                  })}
                  onClick={() => setZone(spot.zone)}
                />
              ))}
        </div>
        {choices.map(({ id, next, preview, on }, index) => {
          const angle = start + (index * 2 * Math.PI) / choices.length;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              className={cn("m-orb", on && "m-on")}
              style={
                {
                  "--x": `calc(var(--rx) * ${Math.cos(angle).toFixed(3)})`,
                  "--y": `calc(var(--ry) * ${Math.sin(angle).toFixed(3)})`,
                  "--d": `${index * 18}ms`,
                } as CSSProperties
              }
              onClick={() => change(next)}
            >
              <CatPreview appearance={preview} size={58} />
              <span>{names[id]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const hues = Array.from({ length: 24 }, (_, index) => index * 15 + 5);

function HueBand({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (hue: number) => void;
}) {
  const { t } = useTranslation("avatar");
  const gap = (hue: number) =>
    Math.min(Math.abs(hue - value), 360 - Math.abs(hue - value));
  const nearest = hues.reduce((best, hue) =>
    gap(hue) < gap(best) ? hue : best,
  );
  return (
    <fieldset className="m-hband m-0 min-w-0 border-0 p-0" aria-label={label}>
      {hues.map((hue) => (
        <button
          key={hue}
          type="button"
          className={cn(hue === nearest && "m-on")}
          aria-pressed={hue === nearest}
          aria-label={t("studio.shade", { value: hue })}
          style={{ "--h": hue } as CSSProperties}
          onClick={() => onChange(hue)}
        />
      ))}
    </fieldset>
  );
}

/** The colour of what is being changed, or why it has none. */
function Paint({
  look,
  zone,
  change,
}: {
  look: AgentAppearance;
  zone: Zone;
  change: Dress["change"];
}) {
  const { t } = useTranslation("avatar");
  const say = (text: string) => <span className="m-hn">{text}</span>;
  if (isWorn(zone))
    return <WornPaint look={look} worn={zone} change={change} />;
  if (zone !== "hue" && zone !== "tone" && zone !== "pattern") return null;
  if (ownCoats.has(look.tone))
    return say(
      t("studio.ownCoat", { tone: t(`traits.tone.values.${look.tone}`) }),
    );
  return (
    <>
      {say(t("studio.coatColor"))}
      <HueBand
        label={t("studio.coatColor")}
        value={look.hue}
        onChange={(hue) => change({ ...look, hue })}
      />
    </>
  );
}

function WornPaint({
  look,
  worn,
  change,
}: {
  look: AgentAppearance;
  worn: Worn;
  change: Dress["change"];
}) {
  const { t } = useTranslation("avatar");
  const names: Record<string, string> = t(`traits.${worn}.values`, {
    returnObjects: true,
  });
  const item = look[worn];
  if (item === "none")
    return <span className="m-hn">{t("studio.nothingWorn")}</span>;
  if (golden.has(item))
    return <span className="m-hn">{t("studio.golden")}</span>;
  const label = t("studio.itemColor", { item: names[item] });
  return (
    <>
      <span className="m-hn">{label}</span>
      <HueBand
        label={label}
        value={look[paints[worn]] ?? look.accent}
        onChange={(hue) => change({ ...look, [paints[worn]]: hue })}
      />
    </>
  );
}

/** Under the cat: the colour at hand, then all that can be changed. */
export function CatFoot({
  appearance,
  dress,
}: {
  appearance: AgentAppearance;
  dress: Dress;
}) {
  const { t } = useTranslation("avatar");
  const row = useRef<HTMLFieldSetElement>(null);
  // On a phone the row scrolls: what is being changed stays in sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: when it changes.
  useEffect(() => {
    row.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [dress.zone]);
  return (
    <>
      <div className="m-hrow">
        <Paint look={appearance} zone={dress.zone} change={dress.change} />
      </div>
      <fieldset
        ref={row}
        className="m-zns m-0 border-0 p-0"
        aria-label={t("studio.title")}
      >
        {dress.zones.map((zone) => (
          <button
            key={zone}
            type="button"
            aria-pressed={zone === dress.zone}
            className={cn(zone === dress.zone && "m-on")}
            onClick={() => dress.setZone(zone)}
          >
            {t(`zones.${zone}`)}
          </button>
        ))}
      </fieldset>
    </>
  );
}
