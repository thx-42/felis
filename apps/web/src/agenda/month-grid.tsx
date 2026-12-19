import type { AgendaItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { AutomationsButton } from "./automations.tsx";
import { ItemChip } from "./item-chip.tsx";
import { countAutomations, splitAutomations } from "./range.ts";

const visible = 3;

/** The month: whole weeks of day cells; a crowded day links to its own view. */
export function MonthGrid({
  columns,
  month,
  now,
  showAutomations,
  onAdd,
  onOpen,
  onPickDay,
  onAutomations,
}: {
  columns: { day: Date; items: AgendaItem[] }[];
  /** 0-11: the month shown, the other days are greyed. */
  month: number;
  now: Date;
  /** Show every routine, heartbeat and run instead of the day's count. */
  showAutomations: boolean;
  onAdd: (day: Date) => void;
  onOpen: (eventId: string) => void;
  onPickDay: (day: Date) => void;
  onAutomations: (day: Date, items: AgendaItem[]) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto">
      <div className="grid grid-cols-7 border-b border-line">
        {columns.slice(0, 7).map(({ day }) => (
          <h2 key={day.getDay()} className="eyebrow py-2 text-center">
            {day.toLocaleDateString(i18n.language, { weekday: "short" })}
          </h2>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-7">
        {columns.map(({ day, items }) => {
          const today = day.toDateString() === now.toDateString();
          const { shown, automations } = splitAutomations(items);
          const count = countAutomations(automations);
          const chips = showAutomations ? items : shown;
          return (
            <section
              key={day.toISOString()}
              className={cn(
                "group relative flex min-h-24 min-w-0 flex-col gap-0.5 border-b border-l border-line p-1",
                day.getMonth() !== month && "text-ink-3",
                today && "bg-hover/40",
              )}
            >
              <header className="flex items-center justify-between">
                <button
                  type="button"
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-xs font-semibold hover:bg-hover",
                    today &&
                      "bg-accent-strong text-white hover:bg-accent-strong",
                  )}
                  onClick={() => onPickDay(day)}
                >
                  {day.getDate()}
                </button>
                {day >= midnight ? (
                  <button
                    type="button"
                    aria-label={t("agenda.event.addOn", {
                      day: day.toLocaleDateString(i18n.language, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      }),
                    })}
                    className="grid size-6 place-items-center rounded-sm text-ink-3 opacity-0 hover:bg-hover hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                    onClick={() => onAdd(day)}
                  >
                    +
                  </button>
                ) : null}
              </header>
              {chips.slice(0, visible).map((item) => (
                <ItemChip
                  key={`${item.kind}-${item.ref}-${item.start}`}
                  item={item}
                  onOpen={onOpen}
                  compact
                  className="truncate whitespace-nowrap"
                />
              ))}
              {chips.length > visible ? (
                <button
                  type="button"
                  className="t3 num rounded-sm px-1 text-left text-[11.5px] hover:bg-hover hover:text-ink"
                  onClick={() => onPickDay(day)}
                >
                  {t("agenda.more", { count: chips.length - visible })}
                </button>
              ) : null}
              {!showAutomations ? (
                <AutomationsButton
                  count={count}
                  className="mt-auto md:self-start md:min-w-11"
                  onClick={() => onAutomations(day, automations)}
                />
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
