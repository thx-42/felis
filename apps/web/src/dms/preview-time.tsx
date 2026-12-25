import { useTranslation } from "react-i18next";

const dayMs = 86_400_000;
const dayOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** « 08:49 », « Yesterday », then « 13 March ». */
export function shortWhen(at: string, language: string, now = new Date()) {
  const date = new Date(at);
  const days = Math.round((dayOf(now) - dayOf(date)) / dayMs);
  if (days === 0) {
    return date.toLocaleTimeString(language, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  if (days === 1) {
    const word = new Intl.RelativeTimeFormat(language, {
      numeric: "auto",
    }).format(-1, "day");
    return word.charAt(0).toLocaleUpperCase(language) + word.slice(1);
  }
  return date.toLocaleDateString(language, { day: "numeric", month: "short" });
}

/** When the last words of a conversation were said. */
export function PreviewTime({ at }: { at: string | undefined }) {
  const { i18n } = useTranslation();
  if (!at) return null;
  return (
    <span aria-hidden="true">
      <time dateTime={at}>{shortWhen(at, i18n.language)}</time>
    </span>
  );
}
