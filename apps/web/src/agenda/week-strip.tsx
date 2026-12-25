import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { type Column, isSameDay } from "./look.ts";
import { DayDots } from "./month-grid.tsx";

type Props = {
  week: readonly Column[];
  chosen: Date;
  now: Date;
  onPickDay: (day: Date) => void;
};

/** A phone's week: seven days to slide a thumb across. */
export function WeekStrip({ week, chosen, now, onPickDay }: Props) {
  const { i18n } = useTranslation();
  return (
    <div className="m-wks">
      {week.map(({ day, items }) => (
        <button
          key={day.toISOString()}
          type="button"
          className={cn(
            isSameDay(day, chosen) && "m-on",
            isSameDay(day, now) && "m-td",
          )}
          aria-pressed={isSameDay(day, chosen)}
          onClick={() => onPickDay(day)}
        >
          <small>
            {day.toLocaleDateString(i18n.language, { weekday: "narrow" })}
          </small>
          <b>{day.getDate()}</b>
          <DayDots items={items} most={3} />
        </button>
      ))}
    </div>
  );
}

/** The days' names over a computer's week. */
export function WeekHead({ week, now, onPickDay }: Omit<Props, "chosen">) {
  const { i18n } = useTranslation();
  return (
    <div className="m-wkh">
      <span />
      {week.map(({ day }) => (
        <button
          key={day.toISOString()}
          type="button"
          className={cn(isSameDay(day, now) && "m-td")}
          onClick={() => onPickDay(day)}
        >
          {day.toLocaleDateString(i18n.language, { weekday: "short" })}{" "}
          <b>{day.getDate()}</b>
        </button>
      ))}
    </div>
  );
}
