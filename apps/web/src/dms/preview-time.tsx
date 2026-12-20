import { useTranslation } from "react-i18next";

export function PreviewTime({ at }: { at: string | undefined }) {
  const { i18n } = useTranslation();
  if (!at) return null;
  const date = new Date(at);
  const sameDay = date.toDateString() === new Date().toDateString();
  return (
    <time
      aria-hidden="true"
      dateTime={at}
      className="num shrink-0 text-xs font-normal text-ink-3"
    >
      {sameDay
        ? date.toLocaleTimeString(i18n.language, {
            hour: "2-digit",
            minute: "2-digit",
          })
        : date.toLocaleDateString(i18n.language, {
            day: "numeric",
            month: "short",
          })}
    </time>
  );
}
