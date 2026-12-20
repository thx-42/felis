import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { cn } from "../lib/cn.ts";
import {
  applyThemeChoice,
  readThemeChoice,
  type ThemeChoice,
} from "../theme/theme.ts";
import { GroupHead } from "./kit.tsx";

const themes: readonly ThemeChoice[] = ["system", "light", "dark"];

/** A miniature of the screen in a theme: the tokens are read inside its own data-theme. */
function Mini({ theme }: { theme: "light" | "dark" }) {
  return (
    <span
      data-theme={theme}
      className="flex h-full min-w-0 flex-1 gap-2 bg-bg p-2"
      aria-hidden="true"
    >
      <span className="h-full w-[28%] min-w-3 rounded-xs bg-raised" />
      <span className="flex flex-1 flex-col gap-1.5">
        <span className="h-2 w-3/5 rounded-[4px] bg-ink opacity-80" />
        <span className="h-2 w-2/5 rounded-[4px] bg-ink opacity-35" />
        <span className="mt-2 h-5 rounded-xs bg-raised" />
      </span>
    </span>
  );
}

function ThemeTile({
  option,
  selected,
  onChoose,
}: {
  option: ThemeChoice;
  selected: boolean;
  onChoose: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onChoose}
      className={cn(
        "flex flex-col gap-2 rounded-md border p-2 text-left font-medium",
        selected
          ? "border-accent bg-accent-soft text-ink"
          : "border-line-2 bg-surface text-ink-2 hover:bg-hover",
      )}
    >
      <span
        className="flex h-[62px] overflow-hidden rounded-sm border border-line"
        aria-hidden="true"
      >
        {option === "system" ? (
          <>
            <Mini theme="dark" />
            <Mini theme="light" />
          </>
        ) : (
          <Mini theme={option} />
        )}
      </span>
      <span className="px-0.5 text-[13px]">
        {t(`appearance.theme.${option}`)}
      </span>
    </button>
  );
}

export function AppearanceSection() {
  const { t } = useTranslation("settings");
  const [choice, setChoice] = useState<ThemeChoice>(() =>
    readThemeChoice(localStorage),
  );

  function choose(next: ThemeChoice) {
    setChoice(next);
    applyThemeChoice(next, document.documentElement, localStorage);
  }

  return (
    <section className="flex flex-col">
      <GroupHead title={t("appearance.title")} />
      <div className="card card-pad flex flex-col gap-5">
        <fieldset
          className="m-0 grid grid-cols-1 gap-2.5 border-0 p-0 sm:grid-cols-3"
          aria-label={t("appearance.themeLabel")}
        >
          {themes.map((option) => (
            <ThemeTile
              key={option}
              option={option}
              selected={choice === option}
              onChoose={() => choose(option)}
            />
          ))}
        </fieldset>
        <div className="field">
          <span className="label">{t("appearance.language")}</span>
          <LanguageSwitch className="w-full" />
        </div>
      </div>
    </section>
  );
}
