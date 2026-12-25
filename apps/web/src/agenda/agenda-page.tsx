import type { AgendaItem } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { PageHead } from "../kit/page.tsx";
import { errorText } from "../settings/errors.ts";
import { SpacePage } from "../shell/space-page.tsx";
import { AgendaBar, AutomationsSwitch } from "./agenda-bar.tsx";
import { DesktopView, PhoneView } from "./agenda-views.tsx";
import { EventDialog, type EventTarget } from "./event-dialog.tsx";
import { ItemsSheet } from "./item-line.tsx";
import { capital, editable, isSameDay } from "./look.ts";
import { useAgenda, useEvents } from "./queries.ts";
import {
  addDays,
  itemsByDay,
  rangeOf,
  shiftCursor,
  splitAutomations,
  type View,
} from "./range.ts";

const longDay = { weekday: "long", day: "numeric", month: "long" } as const;

function pageTitle(
  view: View,
  cursor: Date,
  desktop: boolean,
  language: string,
): string {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString(language, options);
  if (view === "day") return capital(format(cursor, longDay), language);
  if (view === "month" || !desktop) {
    const month = format(cursor, { month: "long", year: "numeric" });
    return capital(month, language);
  }
  const { start, end } = rangeOf("week", cursor);
  const last = addDays(end, -1);
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "long",
  }).formatRange(start, last);
}

/** The days around the cursor, each with what it holds; automations only when asked for. */
function useDays(
  workspaceId: string,
  view: View,
  cursor: Date,
  automations: boolean,
) {
  const { days, start, end } = rangeOf(view, cursor);
  const query = useAgenda(workspaceId, start, end);
  const columns = itemsByDay(days, query.data?.items ?? []).map(
    ({ day, items }) => ({
      day,
      items: automations ? items : splitAutomations(items).shown,
    }),
  );
  return { columns, error: query.error };
}

/** What was pressed: an event to change, or something that is only read. */
function Opened({
  workspaceId,
  read,
  target,
  onClose,
}: {
  workspaceId: string;
  read: AgendaItem | undefined;
  target: EventTarget | undefined;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  if (target !== undefined) {
    return (
      <EventDialog
        workspaceId={workspaceId}
        target={target}
        onClose={onClose}
      />
    );
  }
  if (read === undefined) return null;
  const day = new Date(read.start).toLocaleDateString(i18n.language, longDay);
  return (
    <ItemsSheet
      items={[read]}
      title={capital(day, i18n.language)}
      onOpen={() => undefined}
      onClose={onClose}
    />
  );
}

function AddButton({
  round,
  onClick,
}: {
  round: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation("rooms");
  const label = t("agenda.event.add");
  return (
    <button
      type="button"
      className={round ? "m-round" : "m-bt m-go m-sm"}
      aria-label={label}
      onClick={onClick}
    >
      {round ? <Icon name="plus" /> : label}
    </button>
  );
}

/** The dates, the views and the way through time: one line on a computer. */
function Head({
  cursor,
  onAdd,
  ...bar
}: Parameters<typeof AgendaBar>[0] & { cursor: Date; onAdd: () => void }) {
  const { i18n } = useTranslation();
  const desktop = useDesktop();
  const title = pageTitle(bar.view, cursor, desktop, i18n.language);
  return desktop ? (
    <header className="m-aghead">
      <h1>{title}</h1>
      <AgendaBar {...bar} />
      <AddButton round={false} onClick={onAdd} />
    </header>
  ) : (
    <>
      <PageHead title={title} />
      <AgendaBar {...bar} />
    </>
  );
}

/** Your calendar, what is planned and what agents did, by day, week or month. */
export function AgendaPage({ workspaceId }: { workspaceId: string }) {
  const desktop = useDesktop();
  const now = new Date();
  const [view, setView] = useState<View>(desktop ? "week" : "day");
  const [cursor, setCursor] = useState(() => addDays(now, 0));
  const [target, setTarget] = useState<EventTarget>();
  const [read, setRead] = useState<AgendaItem>();
  const [automations, setAutomations] = useState(false);
  const events = useEvents(workspaceId).data?.events ?? [];
  // The month holds the day, and most weeks: one request serves the three.
  const month = useDays(workspaceId, "month", cursor, automations);
  const week = useDays(workspaceId, "week", cursor, automations);
  const shown = view === "month" ? month : week;
  const open = (item: AgendaItem) => {
    const event = editable(item)
      ? events.find(({ id }) => id === item.ref)
      : undefined;
    if (event) setTarget({ event });
    else setRead(item);
  };
  const add = () => setTarget({ day: cursor >= now ? cursor : now });
  const Shown = desktop ? DesktopView : PhoneView;
  return (
    <SpacePage
      workspaceId={workspaceId}
      action={<AddButton round onClick={add} />}
    >
      <Head
        view={view}
        cursor={cursor}
        onView={setView}
        onStep={(step) => setCursor(shiftCursor(view, cursor, step))}
        onToday={() => setCursor(addDays(now, 0))}
        onAdd={add}
      />
      {shown.error ? <p role="alert">{errorText(shown.error)}</p> : null}
      <Shown
        view={view}
        columns={
          view === "day"
            ? week.columns.filter(({ day }) => isSameDay(day, cursor))
            : shown.columns
        }
        month={month.columns}
        week={week.columns}
        cursor={cursor}
        now={now}
        automations={
          <AutomationsSwitch shown={automations} onChange={setAutomations} />
        }
        onAdd={(day, hour) => setTarget({ day, hour })}
        onOpen={open}
        onChoose={setCursor}
        onPickDay={(day) => {
          setCursor(day);
          setView("day");
        }}
      />
      <Opened
        workspaceId={workspaceId}
        read={read}
        target={target}
        onClose={() => {
          setRead(undefined);
          setTarget(undefined);
        }}
      />
    </SpacePage>
  );
}
