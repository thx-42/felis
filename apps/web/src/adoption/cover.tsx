import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { StoryCat } from "../auth/auth-layout.tsx";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { hues } from "./state.ts";

type Place = { hue: number; size: number; at: CSSProperties };

const family: Place[] = [
  { hue: 305, size: 96, at: { left: 0, top: 78, animationDelay: ".12s" } },
  { hue: 50, size: 96, at: { right: 0, top: 78, animationDelay: ".2s" } },
  { hue: 20, size: 158, at: { left: 86, top: 52 } },
  { hue: 140, size: 62, at: { left: 66, top: 4, animationDelay: ".3s" } },
  { hue: 200, size: 58, at: { right: 72, top: 6, animationDelay: ".36s" } },
];

/** The very first screen: what felis is, before anything is asked. */
export function Cover({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation("adoption");
  return (
    <main
      className="m-enter m-scr m-wel m-solo m-fade m-cover"
      style={skin({ h: 275 })}
    >
      <div className="m-haze" aria-hidden="true" />
      <LanguageSwitch className="m-enter-lang" />
      <div className="m-fam" aria-hidden="true">
        {family.map(({ hue, size, at }) => (
          <span key={hue} style={at}>
            <StoryCat hue={hue} size={size} />
          </span>
        ))}
      </div>
      <h1>{t("cover.title")}</h1>
      <p>{t("cover.text")}</p>
      <button type="button" className="m-bt m-go" onClick={onStart}>
        {t("cover.start")}
      </button>
    </main>
  );
}

/** One's own cat: a colour, a name. */
export function Choose({
  name,
  hue,
  onChange,
  onAdopt,
}: {
  name: string;
  hue: number;
  onChange: (patch: { name?: string; hue?: number }) => void;
  onAdopt: () => void;
}) {
  const { t } = useTranslation("adoption");
  const ready = name.trim() !== "";
  return (
    <main
      className="m-enter m-scr m-solo m-fade m-adopt"
      style={skin({ h: hue })}
    >
      <div className="m-haze" aria-hidden="true" />
      <h1>{t("choose.title")}</h1>
      <p>{t("choose.text")}</p>
      <div key={hue} className="m-adopted" aria-hidden="true">
        <StoryCat hue={hue} size={210} />
      </div>
      <fieldset className="m-hues">
        <legend className="sr-only">{t("choose.colour")}</legend>
        {hues.map((one, index) => (
          <button
            type="button"
            key={one}
            className={cn(one === hue && "m-on")}
            aria-label={t("choose.colourNumber", { number: index + 1 })}
            aria-pressed={one === hue}
            onClick={() => onChange({ hue: one })}
          >
            <StoryCat hue={one} size={36} />
          </button>
        ))}
      </fieldset>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onAdopt();
        }}
      >
        <label>
          <input
            value={name}
            maxLength={14}
            aria-label={t("choose.name")}
            autoComplete="off"
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </label>
        <button type="submit" className="m-bt m-go" disabled={!ready}>
          {ready ? t("choose.adopt", { name: name.trim() }) : t("choose.empty")}
        </button>
      </form>
    </main>
  );
}
