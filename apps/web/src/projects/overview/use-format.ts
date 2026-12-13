import { useTranslation } from "react-i18next";

/** « 12 s », « 4 min » or « 2 h 05 » of work. */
export function useDuration(): (ms: number) => string {
  const { t } = useTranslation("projects");
  return (ms) => {
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return t("stats.seconds", { seconds });
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return t("stats.minutes", { minutes });
    return t("stats.hours", {
      hours: Math.floor(minutes / 60),
      minutes: String(minutes % 60).padStart(2, "0"),
    });
  };
}

/** « 1 284 », « 4,8 M »: a figure that fits a tile. */
export function useNumbers() {
  const { i18n } = useTranslation("projects");
  const plain = new Intl.NumberFormat(i18n.language);
  const compact = new Intl.NumberFormat(i18n.language, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
  });
  return {
    plain: (value: number) => plain.format(value),
    compact: (value: number) => compact.format(value),
    day: (date: string) => day.format(new Date(`${date}T12:00:00Z`)),
  };
}
