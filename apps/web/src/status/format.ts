import {
  type GatewayNetwork,
  gatewayNetworks,
  type HealthItem,
} from "@felis/shared";
import type { TFunction } from "i18next";

export type Tone = "err" | "warn" | "ok";

export function toneColor(tone: Tone): string {
  if (tone === "err") return "var(--danger)";
  if (tone === "warn") return "var(--warn)";
  return "var(--ok)";
}

const rank: Record<HealthItem["status"], number> = {
  err: 0,
  warn: 1,
  ok: 2,
  off: 3,
};

const factKeys = ["network", "account", "agent", "linked"] as const;
type FactKey = (typeof factKeys)[number];

function isNetwork(value: string): value is GatewayNetwork {
  return (gatewayNetworks as readonly string[]).includes(value);
}

export function toneOf(items: readonly HealthItem[]): Tone {
  if (items.some((item) => item.status === "err")) return "err";
  if (items.some((item) => item.status === "warn")) return "warn";
  return "ok";
}

/** The worst problems: errors when there are any, otherwise warnings. */
export function worstItems(items: readonly HealthItem[]): HealthItem[] {
  const tone = toneOf(items);
  if (tone === "ok") return [];
  return items.filter((item) => item.status === tone);
}

export function sortItems(items: readonly HealthItem[]): HealthItem[] {
  return [...items].sort((left, right) => {
    const byStatus = rank[left.status] - rank[right.status];
    return byStatus !== 0 ? byStatus : left.name.localeCompare(right.name);
  });
}

export function formatClock(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}

export function formatEventTime(at: number, locale: string): string {
  const date = new Date(at);
  const sameDay = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(
    locale,
    sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
  ).format(date);
}

function durationOf(diff: number, t: TFunction<"status">): string | undefined {
  if (diff < 3_600_000) {
    return t("time.minutes", { count: Math.floor(diff / 60_000) });
  }
  if (diff < 86_400_000) {
    return t("time.hours", { count: Math.floor(diff / 3_600_000) });
  }
  if (diff < 30 * 86_400_000) {
    return t("time.days", { count: Math.floor(diff / 86_400_000) });
  }
  return undefined;
}

export function formatWhen(
  at: number | null,
  status: HealthItem["status"],
  now: number,
  t: TFunction<"status">,
  locale: string,
): string {
  if (at === null) return t("time.now");
  const diff = Math.max(0, now - at);
  if (diff < 60_000) return t("time.now");
  const since = status === "err";
  const time = durationOf(diff, t);
  if (time === undefined) {
    const date = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
    }).format(at);
    return t(since ? "time.sinceDate" : "time.onDate", { date });
  }
  return t(since ? "time.since" : "time.ago", { time });
}

export function factLabel(t: TFunction<"status">, key: string): string {
  return (factKeys as readonly string[]).includes(key)
    ? t(`facts.${key as FactKey}`)
    : key;
}

export function factValue(
  t: TFunction<"status">,
  key: string,
  value: string,
): string {
  if (value === "") return "—";
  if (key === "network" && isNetwork(value)) return t(`networks.${value}`);
  if (key === "linked") {
    const count = Number(value);
    if (Number.isFinite(count)) return t("people.count", { count });
  }
  return value;
}

export function settingsSectionFor(
  group: HealthItem["group"],
): "providers" | "gateway" | "sensors" | "mcp" | "machines" {
  switch (group) {
    case "gateway":
      return "gateway";
    case "sensors":
      return "sensors";
    case "tools":
      return "mcp";
    case "providers":
      return "providers";
    case "instance":
      return "machines";
  }
}
