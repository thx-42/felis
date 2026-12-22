import { type KeyboardEvent, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** The project's settings, one subject at a time, as Projet-reglages. */
export const settingsTabs = [
  "general",
  "resources",
  "network",
  "variables",
  "git",
  "agents",
  "machine",
  "activity",
] as const;

export type SettingsTab = (typeof settingsTabs)[number];

/** Up and Down go through the tabs, as in a vertical list. */
function moved(tab: SettingsTab, key: string): SettingsTab | undefined {
  const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  if (step === 0) return undefined;
  const at = settingsTabs.indexOf(tab);
  const count = settingsTabs.length;
  return settingsTabs[(at + step + count) % count];
}

/** The tabs on the left, the chosen subject on the right. */
export function SettingsTabs({
  value,
  onChange,
  children,
}: {
  value: SettingsTab;
  onChange: (tab: SettingsTab) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation("projects");
  const id = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = moved(value, event.key);
    if (next === undefined) return;
    event.preventDefault();
    onChange(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <div className="flex gap-6">
      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label={t("settings.title")}
        onKeyDown={onKeyDown}
        className="flex w-[150px] flex-none flex-col gap-0.5"
      >
        {settingsTabs.map((tab) => (
          <button
            key={tab}
            id={`${id}-${tab}`}
            type="button"
            role="tab"
            aria-selected={tab === value}
            aria-controls={`${id}-panel`}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => onChange(tab)}
            className={cn(
              "flex h-8 items-center rounded-sm px-2.5 text-left text-[13px]",
              tab === value
                ? "bg-hover font-medium text-ink"
                : "text-ink-3 hover:bg-raised hover:text-ink-2",
            )}
          >
            {t(`settings.${tab}`)}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${value}`}
        className="flex min-h-[360px] min-w-0 flex-1 flex-col gap-5"
      >
        {children}
      </div>
    </div>
  );
}
