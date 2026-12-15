import { currentLocale } from "../i18n/i18n.ts";

/** "14:00", in the interface's language. */
export function hourOf(iso: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** "40 s", "4 min", "2 h": how long since then. */
export function since(start: string | number, now = Date.now()): string {
  const seconds = Math.max(
    0,
    Math.round((now - new Date(start).getTime()) / 1000),
  );
  const [value, unit] =
    seconds < 60
      ? [seconds, "second" as const]
      : seconds < 3600
        ? [Math.floor(seconds / 60), "minute" as const]
        : [Math.floor(seconds / 3600), "hour" as const];
  return new Intl.NumberFormat(currentLocale(), {
    style: "unit",
    unit,
    unitDisplay: "short",
  }).format(value);
}
