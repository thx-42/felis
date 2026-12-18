import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { pageBeforeSettings } from "../settings/return-to.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { icons } from "./icons.ts";

/** One of the vertical tabs; a link, or a button that acts. */
export const tabClass =
  "nav-item relative w-full max-md:min-h-[50px] max-md:text-[15px] text-left no-underline aria-[current=page]:md:bg-hover aria-[current=page]:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function TabFace({
  icon,
  label,
  value,
}: {
  icon: keyof typeof icons;
  label: string;
  /** What it is set to now, at the right. */
  value?: string | undefined;
}) {
  return (
    <>
      <LineIcon d={icons[icon]} className="size-4" />
      <span className="flex-none">{label}</span>
      {value ? (
        <span className="ml-auto truncate text-[13px] font-normal text-ink-3">
          {value}
        </span>
      ) : null}
    </>
  );
}

/** Escape closes the page, unless something on it took the key first. */
function useCloseOnEscape(close: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const taken =
        event.defaultPrevented ||
        (event.target instanceof Element && event.target.closest("dialog"));
      if (event.key === "Escape" && !taken) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}

/**
 * Settings on the whole screen: tabs on the left, the page beside them. On a
 * phone, the tabs first, then the page chosen, with a way back.
 */
export function SettingsFrame({
  label,
  head,
  tabs,
  open,
  children,
}: {
  label: string;
  head: ReactNode;
  tabs: ReactNode;
  /** On a phone: whether a page was chosen. */
  open: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation(["settings", "shell"]);
  const router = useRouter();
  const close = () => router.history.push(pageBeforeSettings());
  useCloseOnEscape(close);
  return (
    <div className="relative flex min-h-0 flex-1 bg-bg text-ink">
      <nav
        aria-label={label}
        className={cn(
          "relative flex w-full flex-none flex-col gap-0.5 overflow-y-auto bg-panel px-3 pt-5 pb-4 md:w-[264px] md:border-line md:border-r md:px-3.5 md:pt-6",
          open && "max-md:hidden",
        )}
      >
        <span
          aria-hidden="true"
          className="fade fade-down pointer-events-none opacity-15 [--fade:var(--ws,var(--accent))]"
        />
        {head}
        {tabs}
      </nav>
      <div
        className={cn(
          "relative flex min-w-0 flex-1 flex-col overflow-y-auto",
          !open && "max-md:hidden",
        )}
      >
        {children}
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={t("settings:screen.closeLabel")}
        title={t("settings:screen.closeTitle")}
        className={cn(
          "icon-btn absolute top-4 right-[18px] z-10 w-auto gap-2 bg-bg px-2 max-md:top-3 max-md:right-2.5 max-md:min-h-[var(--touch)] max-md:min-w-[var(--touch)]",
          open && "max-md:hidden",
        )}
      >
        <CloseIcon />
        <span className="kbd max-md:hidden">{t("shell:search.escape")}</span>
      </button>
    </div>
  );
}

export function BackButton({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("manage");
  return (
    <button
      type="button"
      onClick={onBack}
      aria-label={t("back")}
      className="icon-btn -ml-2 min-h-[var(--touch)] min-w-[var(--touch)] md:hidden"
    >
      <LineIcon d={icons.back} />
    </button>
  );
}

/** A page: its title, then what it sets, with room for the save bar. */
export function SettingsPane({
  title,
  onBack,
  badge,
  actions,
  children,
}: {
  title: string;
  onBack: () => void;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-7 px-4 pt-3.5 pb-10 md:px-10 md:pt-11">
      <div className="flex flex-wrap items-center gap-2.5 md:min-h-9 md:pr-[90px]">
        <BackButton onBack={onBack} />
        {badge}
        <h1 className="h1 min-w-0 truncate">{title}</h1>
        {actions ? (
          <div className="ml-auto flex items-center gap-1">{actions}</div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** The parts of a page, folded out under its tab while it is open. */
export function SubTabs({ children }: { children: ReactNode }) {
  return (
    <div className="relative mt-0.5 mb-1.5 ml-[21px] flex flex-col gap-px border-line border-l pl-3">
      {children}
    </div>
  );
}

/** One part of a page, under its tab. */
export const subTabClass =
  "nav-item relative h-8 w-full text-left text-[13px] text-ink-3 no-underline hover:text-ink max-md:min-h-[44px] aria-[current=page]:bg-hover aria-[current=page]:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** Two columns side by side, one on a narrow screen. */
export const columnsClass =
  "grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-8";
