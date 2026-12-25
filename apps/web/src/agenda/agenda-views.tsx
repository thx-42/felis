import type { AgendaItem } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DayList } from "./item-line.tsx";
import { type Column, capital, isSameDay } from "./look.ts";
import { MonthGrid } from "./month-grid.tsx";
import type { View } from "./range.ts";
import { TimeGrid } from "./time-grid.tsx";
import { WeekHead, WeekStrip } from "./week-strip.tsx";

type ViewProps = {
  view: View;
  columns: Column[];
  /** The whole month, for the squares beside a day. */
  month: Column[];
  week: Column[];
  cursor: Date;
  now: Date;
  automations: ReactNode;
  onAdd: (day: Date, hour: number) => void;
  onOpen: (item: AgendaItem) => void;
  onPickDay: (day: Date) => void;
  /** Goes to a day without leaving the month or the week. */
  onChoose: (day: Date) => void;
};

export function DesktopView(props: ViewProps) {
  const { view, columns, cursor, now, onPickDay, automations } = props;
  if (view === "month") {
    return (
      <>
        <MonthGrid
          columns={columns}
          month={cursor.getMonth()}
          chosen={cursor}
          now={now}
          onPickDay={onPickDay}
        />
        {automations}
      </>
    );
  }
  if (view === "week") {
    return (
      <>
        <WeekHead week={columns} now={now} onPickDay={onPickDay} />
        <TimeGrid {...props} />
        {automations}
      </>
    );
  }
  return (
    <div className="m-dyg">
      <div>
        <TimeGrid {...props} />
      </div>
      <aside>
        <MonthGrid
          mini
          columns={props.month}
          month={cursor.getMonth()}
          chosen={cursor}
          now={now}
          onPickDay={props.onChoose}
        />
        {automations}
      </aside>
    </div>
  );
}

export function PhoneView(props: ViewProps) {
  const { t, i18n } = useTranslation("rooms");
  const { view, columns, cursor, now, onChoose, onOpen } = props;
  const chosen = columns.find(({ day }) => isSameDay(day, cursor));
  const heading = isSameDay(cursor, now)
    ? t("agenda.today")
    : capital(
        cursor.toLocaleDateString(i18n.language, {
          weekday: "long",
          day: "numeric",
        }),
        i18n.language,
      );
  const strip = (
    <WeekStrip
      week={props.week}
      chosen={cursor}
      now={now}
      onPickDay={onChoose}
    />
  );
  return (
    <>
      {view === "month" ? (
        <MonthGrid
          columns={columns}
          month={cursor.getMonth()}
          chosen={cursor}
          now={now}
          onPickDay={onChoose}
        />
      ) : (
        <>
          {strip}
          <TimeGrid {...props} />
        </>
      )}
      {view === "day" ? null : (
        <>
          <h2 className="m-sec">{heading}</h2>
          <DayList items={chosen?.items ?? []} onOpen={onOpen} />
        </>
      )}
      {props.automations}
    </>
  );
}
