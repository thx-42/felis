import type { AgendaItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { dayAdvice } from "./advice.ts";
import { isSameDay } from "./look.ts";

type DayColumn = { day: Date; items: readonly AgendaItem[] };

function timeOf(date: Date, language: string): string {
  return date.toLocaleTimeString(language, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The advice sentence at the top of the agenda, from today's real events. */
export function DayAdviceLine({
  columns,
  now,
}: {
  columns: readonly DayColumn[];
  now: Date;
}) {
  const { t, i18n } = useTranslation("rooms");
  const today = columns.find(({ day }) => isSameDay(day, now));
  const advice = dayAdvice(today?.items ?? [], now);
  const text =
    advice.kind === "freeDay"
      ? t("agenda.advice.freeDay")
      : advice.kind === "freeUntil"
        ? t("agenda.advice.freeUntil", {
            time: timeOf(advice.at, i18n.language),
          })
        : t("agenda.advice.next", {
            time: timeOf(advice.at, i18n.language),
            title: advice.title || t("agenda.kinds.event"),
          });
  return (
    <div className="m-pan m-flx" role="status">
      <span className="m-gr">{text}</span>
    </div>
  );
}
