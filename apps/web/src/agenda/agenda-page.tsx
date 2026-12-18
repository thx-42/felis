import type { AgendaItem } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { type AutomationDetail, AutomationsDialog } from "./automations.tsx";
import { EventDialog, type EventTarget } from "./event-dialog.tsx";
import { MonthGrid } from "./month-grid.tsx";
import { useAgenda, useEvents } from "./queries.ts";
import { itemsByDay, rangeOf, shiftCursor, type View, views } from "./range.ts";
import { TimeGrid } from "./time-grid.tsx";

function Toolbar({
  title,
  view,
  showAutomations,
  onView,
  onStep,
  onToday,
  onAdd,
  onShowAutomations,
}: {
  title: string;
  view: View;
  showAutomations: boolean;
  onView: (view: View) => void;
  onStep: (step: number) => void;
  onToday: () => void;
  onAdd: () => void;
  onShowAutomations: (show: boolean) => void;
}) {
  const { t } = useTranslation("rooms");
  const chevron = "size-4";
  return (
    <header className="flex flex-wrap items-center gap-3.5 border-b border-line pb-4">
      <h1 className="h1">{title}</h1>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          className="icon-btn"
          aria-label={t(`agenda.previous.${view}`)}
          onClick={() => onStep(-1)}
        >
          <svg
            className={chevron}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14.5 6l-6 6 6 6" />
          </svg>
        </Button>
        <Button variant="secondary" size="sm" onClick={onToday}>
          {t("agenda.today")}
        </Button>
        <Button
          variant="ghost"
          className="icon-btn"
          aria-label={t(`agenda.next.${view}`)}
          onClick={() => onStep(1)}
        >
          <svg
            className={chevron}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9.5 6l6 6-6 6" />
          </svg>
        </Button>
      </div>
      <span className="flex-1" />
      <button
        type="button"
        role="switch"
        aria-checked={showAutomations}
        onClick={() => onShowAutomations(!showAutomations)}
        className="flex items-center gap-2 text-[13px] text-ink-2 max-md:min-h-[var(--touch)]"
      >
        <span
          aria-hidden="true"
          className={cn("switch", showAutomations && "on")}
        />
        {t("agenda.automations.toggle")}
      </button>
      <fieldset aria-label={t("agenda.views.label")} className="seg">
        {views.map((name) => (
          <Button
            key={name}
            variant="ghost"
            aria-pressed={name === view}
            className={name === view ? "on" : ""}
            onClick={() => onView(name)}
          >
            {t(`agenda.views.${name}`)}
          </Button>
        ))}
      </fieldset>
      <Button variant="accent" onClick={onAdd}>
        {t("agenda.event.add")}
      </Button>
    </header>
  );
}

function viewTitle(
  view: View,
  cursor: Date,
  span: { start: Date; end: Date },
  language: string,
  t: TFunction<"rooms">,
): string {
  const format = (options: Intl.DateTimeFormatOptions, date = cursor) =>
    date.toLocaleDateString(language, options);
  if (view === "month") return format({ month: "long", year: "numeric" });
  if (view === "day") {
    return format({
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }
  return t("agenda.week", {
    from: format({ day: "numeric", month: "long" }, span.start),
    to: format(
      { day: "numeric", month: "long", year: "numeric" },
      new Date(span.end.getTime() - 1),
    ),
  });
}

function AgendaGrid({
  view,
  columns,
  month,
  now,
  showAutomations,
  onAdd,
  onOpen,
  onPickDay,
  onAutomations,
}: {
  view: View;
  columns: { day: Date; items: AgendaItem[] }[];
  month: number;
  now: Date;
  showAutomations: boolean;
  onAdd: (day: Date, hour?: number) => void;
  onOpen: (eventId: string) => void;
  onPickDay: (day: Date) => void;
  onAutomations: (day: Date, items: AgendaItem[]) => void;
}) {
  if (view === "month") {
    return (
      <MonthGrid
        columns={columns}
        month={month}
        now={now}
        showAutomations={showAutomations}
        onAdd={(day) => onAdd(day)}
        onOpen={onOpen}
        onPickDay={onPickDay}
        onAutomations={onAutomations}
      />
    );
  }
  return (
    <TimeGrid
      columns={columns}
      now={now}
      showAutomations={showAutomations}
      onAdd={(day, hour) => onAdd(day, hour)}
      onOpen={onOpen}
      onPickDay={view === "week" ? onPickDay : undefined}
      onAutomations={onAutomations}
    />
  );
}

/** Your calendar, routines, visits, reminders and what ran, by month, week or day. */
export function AgendaPage({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation("rooms");
  const [view, setView] = useState<View>("week");
  const [cursor, setCursor] = useState(() => new Date());
  const [target, setTarget] = useState<EventTarget>();
  const [showAutomations, setShowAutomations] = useState(false);
  const [automations, setAutomations] = useState<AutomationDetail>();
  const events = useEvents(workspaceId).data?.events ?? [];
  const { days, start, end } = rangeOf(view, cursor);
  const agenda = useAgenda(workspaceId, start, end);
  const columns = itemsByDay(days, agenda.data?.items ?? []);
  const now = new Date();
  const title = viewTitle(view, cursor, { start, end }, i18n.language, t);
  const open = (id: string) => {
    const event = events.find((entry) => entry.id === id);
    if (event) setTarget({ event });
  };
  const pickDay = (day: Date) => {
    setCursor(day);
    setView("day");
  };
  const openAutomations = (day: Date, items: AgendaItem[]) => {
    setAutomations({ day, items });
  };
  const addEvent = (day: Date, hour?: number) => {
    setTarget(hour === undefined ? { day } : { day, hour });
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-6">
      <Toolbar
        title={title}
        view={view}
        showAutomations={showAutomations}
        onView={setView}
        onStep={(step) => setCursor(shiftCursor(view, cursor, step))}
        onToday={() => setCursor(new Date())}
        onAdd={() => setTarget({ day: cursor >= now ? cursor : now })}
        onShowAutomations={setShowAutomations}
      />
      {agenda.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(agenda.error)}
        </p>
      ) : null}
      <AgendaGrid
        view={view}
        columns={columns}
        month={cursor.getMonth()}
        now={now}
        showAutomations={showAutomations}
        onAdd={addEvent}
        onOpen={open}
        onPickDay={pickDay}
        onAutomations={openAutomations}
      />
      <AutomationsDialog
        detail={automations}
        onClose={() => setAutomations(undefined)}
        onOpen={open}
      />
      {target === undefined ? null : (
        <EventDialog
          workspaceId={workspaceId}
          target={target}
          onClose={() => setTarget(undefined)}
        />
      )}
    </div>
  );
}
