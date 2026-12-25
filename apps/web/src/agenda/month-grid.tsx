import type { AgendaItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { type Column, isSameDay, itemHue, itemKey } from "./look.ts";

/** Up to four small squares: how full a day is, without a word. */
export function DayDots({
  items,
  most = 4,
}: {
  items: readonly AgendaItem[];
  most?: number;
}) {
  return (
    <span className="m-px3">
      {items.slice(0, most).map((item) => (
        <i key={itemKey(item)} style={skin({ h: itemHue(item) })} />
      ))}
    </span>
  );
}

const visible = 3;

function DayNames({ items }: { items: readonly AgendaItem[] }) {
  const { t } = useTranslation("rooms");
  return (
    <>
      {items.slice(0, visible).map((item) => (
        <span
          key={itemKey(item)}
          className="m-me3"
          style={skin({ h: itemHue(item) })}
        >
          {item.title || t(`agenda.kinds.${item.kind}`)}
        </span>
      ))}
      {items.length > visible ? <small>+{items.length - visible}</small> : null}
    </>
  );
}

/** Whole weeks of days; a day pressed is a day shown. */
export function MonthGrid({
  columns,
  month,
  chosen,
  now,
  mini = false,
  onPickDay,
}: {
  columns: readonly Column[];
  /** 0-11: the month shown, the other days are dimmed. */
  month: number;
  chosen: Date;
  now: Date;
  /** Beside a day: squares instead of names. */
  mini?: boolean;
  onPickDay: (day: Date) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const small = !useDesktop() || mini;
  return (
    <div className={cn("m-mon", mini && "m-mini")}>
      {columns.slice(0, 7).map(({ day }) => (
        <span key={day.getDay()} className="m-dw">
          {day.toLocaleDateString(i18n.language, {
            weekday: small ? "narrow" : "long",
          })}
        </span>
      ))}
      {columns.map(({ day, items }) => (
        <button
          key={day.toISOString()}
          type="button"
          className={cn(
            day.getMonth() !== month && "m-out",
            isSameDay(day, now) && "m-td",
            isSameDay(day, chosen) && "m-on",
          )}
          aria-label={`${day.toLocaleDateString(i18n.language, {
            day: "numeric",
            month: "long",
          })}, ${t("agenda.count", { count: items.length })}`}
          onClick={() => onPickDay(day)}
        >
          <b>{day.getDate()}</b>
          {small ? <DayDots items={items} /> : <DayNames items={items} />}
        </button>
      ))}
    </div>
  );
}
