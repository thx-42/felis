import type { AgendaItem } from "@felis/shared";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { ItemChip } from "./item-chip.tsx";
import { layoutDay, splitSeries } from "./range.ts";

/** Pixels per hour. */
const hourHeight = 52;
const hours = Array.from({ length: 24 }, (_, hour) => hour);

type Column = { day: Date; items: AgendaItem[] };

function DayBody({
  day,
  items,
  now,
  onAdd,
  onOpen,
}: {
  day: Date;
  items: AgendaItem[];
  now: Date;
  onAdd: (day: Date, hour: number) => void;
  onOpen: (eventId: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const isToday = day.toDateString() === now.toDateString();
  const minutes = now.getHours() * 60 + now.getMinutes();
  return (
    <div
      className={cn("relative border-l border-line", isToday && "bg-hover/40")}
      style={{ height: hourHeight * 24 }}
    >
      {hours.map((hour) => {
        const slot = new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate(),
          hour + 1,
        );
        return (
          <button
            key={hour}
            type="button"
            tabIndex={-1}
            disabled={slot <= now}
            aria-label={t("agenda.event.addAt", {
              day: day.toLocaleDateString(i18n.language, {
                weekday: "long",
                day: "numeric",
                month: "long",
              }),
              hour: `${String(hour).padStart(2, "0")}:00`,
            })}
            className="block w-full border-t border-line hover:bg-hover disabled:pointer-events-none"
            style={{ height: hourHeight }}
            onClick={() => onAdd(day, hour)}
          />
        );
      })}
      {layoutDay(day, splitSeries(items).timed).map(
        ({ item, top, height, lane, lanes }) => (
          <ItemChip
            key={`${item.kind}-${item.ref}-${item.start}`}
            item={item}
            onOpen={onOpen}
            compact={height * (hourHeight / 60) < 44}
            className="absolute h-full shadow-sm"
            style={{
              top: (top / 60) * hourHeight,
              height: (height / 60) * hourHeight - 2,
              left: `calc(${(lane / lanes) * 100}% + 2px)`,
              width: `calc(${100 / lanes}% - 4px)`,
            }}
          />
        ),
      )}
      {isToday ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-10 h-px bg-danger"
          style={{ top: (minutes / 60) * hourHeight }}
        >
          <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
        </div>
      ) : null}
    </div>
  );
}

/** A day's name, then its series (D-134): repeats too dense to place on the hours. */
function DayHead({
  day,
  series,
  today,
  onOpen,
  onPickDay,
}: {
  day: Date;
  series: AgendaItem[];
  today: boolean;
  onOpen: (eventId: string) => void;
  onPickDay: ((day: Date) => void) | undefined;
}) {
  const { t, i18n } = useTranslation("rooms");
  const name = day.toLocaleDateString(i18n.language, {
    weekday: "short",
    day: "numeric",
  });
  return (
    <div className="flex min-w-0 flex-col gap-1 border-l border-line px-1 pb-1">
      <h2 className="py-2 text-center">
        {onPickDay ? (
          <button
            type="button"
            className={cn(
              "eyebrow inline-flex items-center justify-center rounded-full px-2.5 py-1 max-md:rounded-md max-md:px-1 hover:bg-hover",
              today && "bg-accent-strong text-white hover:bg-accent-strong",
            )}
            onClick={() => onPickDay(day)}
          >
            {name}
          </button>
        ) : (
          <span
            className={cn(
              "eyebrow inline-flex items-center justify-center rounded-full px-2.5 py-1 max-md:rounded-md max-md:px-1",
              today && "bg-accent-strong text-white",
            )}
          >
            {name}
          </span>
        )}
      </h2>
      {series.length > 0 ? (
        <ul
          aria-label={t("agenda.seriesLabel")}
          className="flex flex-col gap-0.5"
        >
          {series.map((item) => (
            <li key={`${item.kind}-${item.ref}-${item.start}`}>
              <ItemChip item={item} onOpen={onOpen} compact />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Week or day: hours down the side, one column per day, items placed by time. */
export function TimeGrid({
  columns,
  now,
  onAdd,
  onOpen,
  onPickDay,
}: {
  columns: Column[];
  now: Date;
  onAdd: (day: Date, hour: number) => void;
  onOpen: (eventId: string) => void;
  /** Absent when the view already is a single day. */
  onPickDay: ((day: Date) => void) | undefined;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const first = columns[0]?.day.getTime();
  // Open on the working day: an hour before now, or 7:00 away from today.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the shown days change
  useEffect(() => {
    const showsToday = columns.some(
      ({ day }) => day.toDateString() === now.toDateString(),
    );
    const hour = showsToday ? Math.max(0, now.getHours() - 1) : 7;
    if (scroller.current) scroller.current.scrollTop = hour * hourHeight;
  }, [first, columns.length]);
  const template = `3.5rem repeat(${columns.length}, minmax(0, 1fr))`;
  return (
    <div
      ref={scroller}
      className="min-h-0 flex-1 overflow-auto border-t border-line"
    >
      <div
        className="sticky top-0 z-20 grid border-b border-line bg-bg"
        style={{ gridTemplateColumns: template }}
      >
        <div />
        {columns.map(({ day, items }) => (
          <DayHead
            key={day.toISOString()}
            day={day}
            series={splitSeries(items).series}
            today={day.toDateString() === now.toDateString()}
            onOpen={onOpen}
            onPickDay={onPickDay}
          />
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: template }}>
        <div className="relative" style={{ height: hourHeight * 24 }}>
          {hours.slice(1).map((hour) => (
            <span
              key={hour}
              className="t3 num absolute right-2 -translate-y-1/2 text-[11px]"
              style={{ top: hour * hourHeight }}
            >
              {String(hour).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {columns.map(({ day, items }) => (
          <DayBody
            key={day.toISOString()}
            day={day}
            items={items}
            now={now}
            onAdd={onAdd}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}
