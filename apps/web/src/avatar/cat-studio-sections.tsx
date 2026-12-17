import { catPalette } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CatPreview } from "./cat-avatar.tsx";
import { traitValues } from "./cat-labels.ts";
import { catPresets } from "./cat-studio-model.ts";
import { PaletteChoices, TraitChoices } from "./cat-studio-options.tsx";
import type { StudioProps, Tab } from "./cat-studio-types.ts";

function ToneOptions({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  return (
    <div className="cat-studio-stack">
      <TraitChoices
        {...props}
        trait="tone"
        values={traitValues.tone}
        columns="wide"
      />
      {["siamese", "black"].includes(props.appearance.tone) ? null : (
        <TraitChoices {...props} trait="pattern" values={traitValues.pattern} />
      )}
      {!["black", "siamese", "cream"].includes(props.appearance.tone) && (
        <PaletteChoices
          {...props}
          trait="hue"
          label={t("studio.coatColor")}
          value={props.appearance.hue}
          colors={catPalette.map(({ color, hue }) => ({
            label: t(`colors.${color}`),
            value: hue,
          }))}
          onChange={props.onChange}
        />
      )}
    </div>
  );
}

function FaceOptions({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  return (
    <div className="cat-studio-stack">
      <TraitChoices
        {...props}
        trait="mood"
        values={traitValues.mood}
        columns="wide"
      />
      <PaletteChoices
        {...props}
        trait="eyes"
        label={t("traits.eyes.label")}
        value={props.appearance.eyes}
        colors={traitValues.eyes.map((value) => ({
          label: t(`traits.eyes.values.${value}`),
          value,
        }))}
        onChange={props.onChange}
      />
    </div>
  );
}

const parts = ["head", "face", "neck"] as const;
function AccessoryOptions({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  const [part, setPart] = useState<(typeof parts)[number]>("head");
  return (
    <div className="cat-studio-stack">
      <div className="cat-studio-mode">
        {parts.map((trait) => (
          <button
            type="button"
            key={trait}
            className={part === trait ? "is-active" : ""}
            aria-pressed={part === trait}
            onClick={() => setPart(trait)}
          >
            {t(`traits.${trait}.label`)}
          </button>
        ))}
      </div>
      <TraitChoices {...props} trait={part} values={traitValues[part]} />
      <PaletteChoices
        {...props}
        trait="accent"
        label={t("accessoryColor")}
        value={props.appearance.accent}
        colors={catPalette.map(({ color, hue }) => ({
          label: t(`colors.${color}`),
          value: hue,
        }))}
        onChange={props.onChange}
      />
    </div>
  );
}

function Presets({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  const names = t("studio.preset", { returnObjects: true }) as Record<
    string,
    string
  >;
  return (
    <div className="cat-studio-presets">
      {catPresets.map(({ name, appearance }) => (
        <button
          key={name}
          aria-label={names[name]}
          type="button"
          className={cn(
            "cat-studio-choice",
            JSON.stringify(props.appearance) === JSON.stringify(appearance) &&
              "is-selected",
          )}
          aria-pressed={
            JSON.stringify(props.appearance) === JSON.stringify(appearance)
          }
          onClick={() => props.onChange(appearance)}
        >
          <CatPreview appearance={appearance} size={72} />
          <span>{names[name] ?? name}</span>
        </button>
      ))}
    </div>
  );
}

export function Collection({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  return (
    <div className="cat-studio-stack">
      <p className="t2">+ {t("studio.new")}</p>
      {parts.map((trait) => (
        <TraitChoices
          key={trait}
          {...props}
          trait={trait}
          values={traitValues[trait].slice(1)}
          columns="wide"
          collection
        />
      ))}
    </div>
  );
}
export function TabPanel({ tab, props }: { tab: Tab; props: StudioProps }) {
  if (tab === "presets") return <Presets props={props} />;
  if (tab === "coat") return <ToneOptions props={props} />;
  if (tab === "face") return <FaceOptions props={props} />;
  return <AccessoryOptions props={props} />;
}

export function MinimalPalette({ props }: { props: StudioProps }) {
  const { t } = useTranslation("avatar");
  const colors = catPalette.map(({ color, hue }) => ({
    label: t(`colors.${color}`),
    value: hue,
  }));
  return (
    <div className="cat-studio-minimal">
      <PaletteChoices
        {...props}
        trait="hue"
        label={t("studio.coatColor")}
        value={props.appearance.hue}
        colors={[
          ...colors,
          { label: t("traits.tone.values.black"), value: "black" },
        ]}
        onChange={props.onChange}
      />
    </div>
  );
}
