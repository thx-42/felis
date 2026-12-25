import {
  type EventColor,
  type EventInput,
  type EventReminder,
  eventInputSchema,
  type PlannedEvent,
} from "@felis/shared";

/** The form's fields: dates as `datetime-local` writes them, in local time. */
export type EventDraft = Omit<
  EventInput,
  "start" | "end" | "color" | "reminder" | "location" | "participants"
> & {
  start: string;
  end: string;
  color: EventColor | null;
  reminder: EventReminder;
  location: string;
  participants: string[];
};

const hourMs = 3_600_000;

export function toLocalInput(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** A new event on that day: at the hour clicked, else at nine, or at the next full hour once past it. */
export function newDraft(day: Date, now = new Date(), hour = 9): EventDraft {
  const nine = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
  const next = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours() + 1,
  );
  const start = nine > now ? nine : next;
  return {
    title: "",
    description: "",
    start: toLocalInput(start),
    end: toLocalInput(new Date(start.getTime() + hourMs)),
    repeat: "none",
    color: 275,
    reminder: "none",
    agentMemberId: "",
    location: "",
    participants: [],
  };
}

export function draftOf(event: PlannedEvent): EventDraft {
  const {
    id: _id,
    mine: _mine,
    start,
    end,
    location,
    participants,
    ...rest
  } = event;
  return {
    ...rest,
    location: location ?? "",
    participants: participants ?? [],
    color: rest.color ?? null,
    reminder: rest.reminder ?? "none",
    start: toLocalInput(new Date(start)),
    end: toLocalInput(new Date(end)),
  };
}

/** Moving the start takes the end along, so the event keeps its length. */
export function withStart(draft: EventDraft, start: string): EventDraft {
  const length = Date.parse(draft.end) - Date.parse(draft.start);
  const moved = Date.parse(start) + length;
  return {
    ...draft,
    start,
    end: Number.isNaN(moved) ? draft.end : toLocalInput(new Date(moved)),
  };
}

/** What the server takes; undefined while the form is incomplete. */
export function inputOf(draft: EventDraft): EventInput | undefined {
  const instant = (value: string) =>
    Number.isNaN(Date.parse(value)) ? value : new Date(value).toISOString();
  return eventInputSchema.safeParse({
    ...draft,
    location: draft.location.trim() || undefined,
    start: instant(draft.start),
    end: instant(draft.end),
  }).data;
}
