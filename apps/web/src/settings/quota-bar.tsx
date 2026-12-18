import type { QuotaWindow } from "@felis/shared";
import { currentLocale, i18n } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";

function timeText(at: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}

function weekdayText(at: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: "long",
  }).format(at);
}

function dateText(at: Date): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: "numeric",
    month: "long",
  }).format(at);
}

/** The name of a subscription's usage window, as in the mockup. */
export function quotaLabel(window: QuotaWindow): string {
  if (window.windowMinutes !== null && window.windowMinutes <= 300) {
    return i18n.t("settings:quotaBar.session");
  }
  return i18n.t("settings:quotaBar.week");
}

/** "Resets today at 17:00", "Monday at 09:00"… */
export function resetText(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const days = Math.round(
    (new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  const time = timeText(at);
  if (days === 0) return i18n.t("settings:quotaBar.resetToday", { time });
  if (days === 1) return i18n.t("settings:quotaBar.resetTomorrow", { time });
  if (days < 7) {
    return i18n.t("settings:quotaBar.resetWeekday", {
      weekday: weekdayText(at),
      time,
    });
  }
  return i18n.t("settings:quotaBar.resetDate", {
    date: dateText(at),
    time,
  });
}

/** One usage window: its name and share used, a bar, its reset time. */
export function QuotaBar({
  window,
  label,
}: {
  window: QuotaWindow;
  /** The service's own name for the window, when it gives one. */
  label?: string | undefined;
}) {
  const high = window.usedPercent >= 80;
  const tint = high ? "bg-warn" : "bg-accent";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between gap-2 text-sm">
        <span className="t2">{label ?? quotaLabel(window)}</span>
        <span className="num">
          {i18n.t("settings:quotaBar.percent", { value: window.usedPercent })}
        </span>
      </div>
      <div className="bar">
        <i className={tint} style={{ width: `${window.usedPercent}%` }} />
      </div>
      {window.resetsAt === null ? null : (
        <p className={cn("text-xs", high ? "text-warn" : "t3")}>
          {resetText(window.resetsAt)}
        </p>
      )}
    </div>
  );
}
