import type { CaldavSensorConfig } from "@felis/shared";
import ical from "ical-generator";
import { type ParameterValue, parseICS } from "node-ical";
import { createDAVClient, type DAVCalendar } from "tsdav";
import { newId } from "../db/id.ts";
import { AppError } from "../errors.ts";
import { occurrencesOf } from "./calendar-expand.ts";
import { googleTokenUrl } from "./google-tokens.ts";

export { maxOccurrencesPerEvent } from "./calendar-expand.ts";

export type CalendarEvent = {
  uid: string;
  title: string;
  start: Date;
  end: Date;
  description: string;
};

/** The config with its secrets already taken from the vault. */
export type CaldavConnection = Omit<
  CaldavSensorConfig,
  "password" | "kind" | "everyMinutes" | "google"
> & {
  /** For Google, the refresh token. */
  password: string;
  google?: { clientId: string; clientSecret: string } | undefined;
};

export type CalendarRange = { from: Date; to: Date };

export type NewCalendarEvent = {
  title: string;
  start: Date;
  durationMinutes: number;
};

/** The config with its secrets taken from the vault, ready to connect. */
export function connectionOf(
  config: CaldavSensorConfig,
  resolve: (ref: string) => string,
): CaldavConnection {
  const { google } = config;
  return {
    url: config.url,
    user: config.user,
    password: resolve(config.password),
    ...(config.calendar === undefined ? {} : { calendar: config.calendar }),
    ...(google && {
      google: {
        clientId: google.clientId,
        clientSecret: resolve(google.clientSecret),
      },
    }),
  };
}

const dayMs = 86_400_000;
/** One calendar read keeps at most this many events in total. */
export const maxCalendarEvents = 1000;

function textOf(value: ParameterValue | undefined): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : value.val;
}

function displayNameOf(calendar: DAVCalendar): string {
  const name = calendar.displayName;
  return typeof name === "string" ? name : "";
}

/** The events of an iCalendar text that fall in the range, recurrences expanded. */
export function eventsFromIcs(
  ics: string,
  range: CalendarRange,
): CalendarEvent[] {
  const parsed = parseICS(ics);
  const events: CalendarEvent[] = [];
  for (const component of Object.values(parsed)) {
    if (events.length >= maxCalendarEvents) break;
    if (component?.type !== "VEVENT" || component.status === "CANCELLED") {
      continue;
    }
    for (const occurrence of occurrencesOf(component, range)) {
      if (events.length >= maxCalendarEvents) break;
      events.push({
        uid: component.uid,
        title: textOf(component.summary),
        start: occurrence.start,
        end: occurrence.end,
        description: textOf(component.description),
      });
    }
  }
  return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function connect(connection: CaldavConnection) {
  const { google } = connection;
  if (google) {
    // tsdav trades the refresh token for an access token on each connection.
    return createDAVClient({
      serverUrl: connection.url,
      credentials: {
        username: connection.user,
        refreshToken: connection.password,
        clientId: google.clientId,
        clientSecret: google.clientSecret,
        tokenUrl: googleTokenUrl,
      },
      authMethod: "Oauth",
      defaultAccountType: "caldav",
    });
  }
  return createDAVClient({
    serverUrl: connection.url,
    credentials: { username: connection.user, password: connection.password },
    authMethod: "Basic",
    defaultAccountType: "caldav",
  });
}

function unreachable(connection: CaldavConnection, cause: unknown): AppError {
  return new AppError("CALDAV_UNREACHABLE", "common:errors.caldavUnreachable", {
    params: { url: connection.url },
    cause,
  });
}

function keptCalendars(
  calendars: DAVCalendar[],
  connection: CaldavConnection,
): DAVCalendar[] {
  if (connection.calendar === undefined) return calendars;
  return calendars.filter(
    (calendar) => displayNameOf(calendar) === connection.calendar,
  );
}

async function calendarsOf(connection: CaldavConnection) {
  const client = await connect(connection);
  return {
    client,
    calendars: keptCalendars(await client.fetchCalendars(), connection),
  };
}

/** The events of the selected calendars between `from` and `to`. */
export async function listEvents(
  connection: CaldavConnection,
  range: CalendarRange,
): Promise<CalendarEvent[]> {
  let client: Awaited<ReturnType<typeof connect>>;
  let calendars: DAVCalendar[];
  try {
    ({ client, calendars } = await calendarsOf(connection));
  } catch (error) {
    throw unreachable(connection, error);
  }
  const events: CalendarEvent[] = [];
  for (const calendar of calendars) {
    if (events.length >= maxCalendarEvents) break;
    let objects: Awaited<ReturnType<typeof client.fetchCalendarObjects>>;
    try {
      objects = await client.fetchCalendarObjects({
        calendar,
        timeRange: {
          start: range.from.toISOString(),
          end: range.to.toISOString(),
        },
      });
    } catch (error) {
      throw unreachable(connection, error);
    }
    for (const object of objects) {
      if (events.length >= maxCalendarEvents) break;
      if (typeof object.data === "string") {
        events.push(...eventsFromIcs(object.data, range));
      }
    }
  }
  return events
    .slice(0, maxCalendarEvents)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Adds one event to the first selected calendar. */
export async function addEvent(
  connection: CaldavConnection,
  event: NewCalendarEvent,
): Promise<{ uid: string }> {
  let client: Awaited<ReturnType<typeof connect>>;
  let calendars: DAVCalendar[];
  try {
    ({ client, calendars } = await calendarsOf(connection));
  } catch (error) {
    throw unreachable(connection, error);
  }
  const calendar = calendars[0];
  if (!calendar) {
    throw new AppError("CALDAV_NO_CALENDAR", "common:errors.caldavNoCalendar", {
      params: { calendar: connection.calendar ?? connection.url },
    });
  }
  const uid = newId();
  const start = event.start;
  const end = new Date(start.getTime() + event.durationMinutes * 60_000);
  const calendarText = ical({ name: "felis" });
  calendarText.createEvent({ id: uid, start, end, summary: event.title });
  try {
    const response = await client.createCalendarObject({
      calendar,
      filename: `${uid}.ics`,
      iCalString: calendarText.toString(),
    });
    if (!response.ok) {
      throw new Error(`CalDAV refused the event: HTTP ${response.status}`);
    }
  } catch (error) {
    throw unreachable(connection, error);
  }
  return { uid };
}

/** Connects and lists the calendars: the "Test" button. */
export async function testCalendar(
  connection: CaldavConnection,
): Promise<{ calendars: string[] }> {
  try {
    const client = await connect(connection);
    const calendars = await client.fetchCalendars();
    return {
      calendars: calendars.map(displayNameOf).filter((name) => name !== ""),
    };
  } catch (error) {
    throw unreachable(connection, error);
  }
}

/** Two weeks ahead, the window the calendar watch reads. */
export function calendarWindow(now: Date): CalendarRange {
  return { from: now, to: new Date(now.getTime() + 14 * dayMs) };
}
