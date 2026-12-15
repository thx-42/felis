import { expect, test } from "vitest";
import {
  eventsFromIcs,
  maxCalendarEvents,
  maxOccurrencesPerEvent,
} from "./caldav.ts";

const weekly = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//felis//test//EN
BEGIN:VEVENT
UID:weekly@example.test
DTSTAMP:20261201T000000Z
DTSTART:20261201T100000Z
DTEND:20261201T110000Z
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Réunion d'équipe
DESCRIPTION:Point hebdomadaire
END:VEVENT
BEGIN:VEVENT
UID:later@example.test
DTSTAMP:20261201T000000Z
DTSTART:20270110T100000Z
DTEND:20270110T110000Z
SUMMARY:Trop loin
END:VEVENT
END:VCALENDAR`;

test("expands a weekly rule into the occurrences inside the range", () => {
  const events = eventsFromIcs(weekly, {
    from: new Date("2026-12-01T00:00:00Z"),
    to: new Date("2027-01-05T00:00:00Z"),
  });
  expect(events.map((event) => event.start.toISOString())).toEqual([
    "2026-12-01T10:00:00.000Z",
    "2026-12-08T10:00:00.000Z",
    "2026-12-15T10:00:00.000Z",
    "2026-12-22T10:00:00.000Z",
  ]);
  expect(events[0]).toMatchObject({
    uid: "weekly@example.test",
    title: "Réunion d'équipe",
    description: "Point hebdomadaire",
  });
});

function eventIcs(uid: string, rrule: string): string {
  return `BEGIN:VEVENT
UID:${uid}
DTSTAMP:20261201T000000Z
DTSTART:20261201T100000Z
DTEND:20261201T101000Z
RRULE:${rrule}
SUMMARY:Dense
END:VEVENT`;
}

test("caps a pathological secondly rule and the total events of one read", () => {
  const range = {
    from: new Date("2026-12-01T00:00:00Z"),
    to: new Date("2026-12-15T00:00:00Z"),
  };
  const dense = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//felis//test//EN
${eventIcs("dense@example.test", "FREQ=SECONDLY")}
END:VCALENDAR`;
  const capped = eventsFromIcs(dense, range);
  expect(capped).toHaveLength(maxOccurrencesPerEvent);
  expect(capped[0]?.start.toISOString()).toBe("2026-12-01T10:00:00.000Z");

  const many = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//felis//test//EN
${Array.from({ length: 6 }, (_, index) =>
  eventIcs(`many-${index}@example.test`, "FREQ=MINUTELY"),
).join("\n")}
END:VCALENDAR`;
  expect(eventsFromIcs(many, range)).toHaveLength(maxCalendarEvents);
});
