import { useTranslation } from "react-i18next";

const dayMs = 86_400_000;
const start = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** The day something was said, to tell when it changes; nothing without a date. */
export function dayOf(iso: string | undefined): number | undefined {
  const date = new Date(iso ?? "");
  return Number.isNaN(date.valueOf()) ? undefined : start(date);
}

/** « today », « yesterday », then « Monday 3 March », to put inside a sentence. */
export function dayText(day: number, language: string, now = new Date()) {
  const away = Math.round((day - start(now)) / dayMs);
  return away === 0 || away === -1
    ? new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(
        away,
        "day",
      )
    : new Intl.DateTimeFormat(language, {
        weekday: "long",
        day: "numeric",
        month: "long",
        ...(new Date(day).getFullYear() === now.getFullYear()
          ? {}
          : { year: "numeric" }),
      }).format(day);
}

/** The same day on its own. */
export function dayName(day: number, language: string, now = new Date()) {
  const name = dayText(day, language, now);
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}

/** Between two days of a conversation. */
export function DayMark({ day }: { day: number }) {
  const { i18n } = useTranslation();
  return <div className="m-day">{dayName(day, i18n.language)}</div>;
}
