import type { AgendaItem } from "@felis/shared";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import {
  type Column,
  clock,
  firstHour,
  isSameDay,
  itemHue,
  itemKey,
} from "./look.ts";
import { isAutomation, layoutDay, type Placed, unfoldHours } from "./range.ts";

type Hours = { first: number; height: number };

function Block({
  placed: { item, top, height, lane, lanes },
  hours,
  onOpen,
}: {
  placed: Placed;
  hours: Hours;
  onOpen: (item: AgendaItem) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const at = clock(item.start, i18n.language);
  const name = item.title || t(`agenda.kinds.${item.kind}`);
  const size = Math.max(20, (height / 60) * hours.height - 2);
  const share = 100 / lanes;
  return (
    <button
      type="button"
      className={cn(
        "m-he",
        isAutomation(item) && "m-au",
        size < (hours.height > 56 ? 40 : 80) && "m-sm",
      )}
      style={{
        ...skin({ h: itemHue(item) }),
        top: (top / 60 - hours.first) * hours.height,
        height: size,
        ...(lanes > 1 && {
          left: `calc(${lane * share}% + 3px)`,
          right: `calc(${100 - (lane + 1) * share}% + 3px)`,
        }),
      }}
      aria-label={`${at}, ${name}`}
      onClick={() => onOpen(item)}
    >
      <b>
        {item.count > 1
          ? `${t("agenda.series.times", { count: item.count })} `
          : null}
        {name}
      </b>
      <small>{at}</small>
    </button>
  );
}

function DayColumn({
  column: { day, items },
  hours,
  now,
  onAdd,
  onOpen,
}: {
  column: Column;
  hours: Hours;
  now: Date;
  onAdd: (day: Date, hour: number) => void;
  onOpen: (item: AgendaItem) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const today = isSameDay(day, now);
  const name = day.toLocaleDateString(i18n.language, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const past = (hour: number) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour + 1) <= now;
  const line = now.getHours() + now.getMinutes() / 60 - hours.first;
  return (
    <div className={cn("m-hc", today && "m-td")}>
      {hoursFrom(hours.first).map((hour) => (
        <button
          key={hour}
          type="button"
          tabIndex={-1}
          className="m-hs"
          disabled={past(hour)}
          aria-label={t("agenda.event.addAt", {
            day: name,
            hour: `${String(hour).padStart(2, "0")}:00`,
          })}
          onClick={() => onAdd(day, hour)}
        />
      ))}
      {layoutDay(day, unfoldHours(items)).map((placed) => (
        <Block
          key={itemKey(placed.item)}
          placed={placed}
          hours={hours}
          onOpen={onOpen}
        />
      ))}
      {today && line > 0 ? (
        <i
          aria-hidden="true"
          className="m-nw2"
          style={{ top: line * hours.height }}
        />
      ) : null}
    </div>
  );
}

const hoursFrom = (first: number) =>
  Array.from({ length: 24 - first }, (_, index) => first + index);

/** Hours down the side, one column per day, each thing at its place. */
export function TimeGrid({
  columns,
  now,
  onAdd,
  onOpen,
}: {
  columns: readonly Column[];
  now: Date;
  onAdd: (day: Date, hour: number) => void;
  onOpen: (item: AgendaItem) => void;
}) {
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const scroller = useRef<HTMLDivElement>(null);
  const one = columns.length === 1;
  const height = desktop ? 56 : one ? 58 : 26;
  const first = firstHour(columns);
  const start = columns[0]?.day.getTime();
  // Opens where the day begins, even when something happens in the night.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the shown days change
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = (7 - first) * height;
  }, [start, columns.length, first]);
  return (
    <div
      ref={scroller}
      className={cn("m-hg", one && "m-one")}
      style={{ "--hh": `${height}px` } as React.CSSProperties}
    >
      <div className="m-hh">
        {hoursFrom(first).map((hour, index) => (
          <span key={hour} style={{ height }}>
            {index > 0 && (height > 40 || index % 3 === 0)
              ? t("agenda.hour", { hour })
              : null}
          </span>
        ))}
      </div>
      {columns.map((column) => (
        <DayColumn
          key={column.day.toISOString()}
          column={column}
          hours={{ first, height }}
          now={now}
          onAdd={onAdd}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}
