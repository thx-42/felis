// Routes of the agenda page, registered with on() from ../fake-api.ts.
import type { AgendaItem, PlannedEvent } from "@felis/shared";
import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const hour = 3_600_000;
const day = 24 * hour;

// The page asks for the week it shows (from Monday midnight, local time): the
// events are laid out in whichever week that is, Monday being day 0.
type Seed = { title: string; day: number; hour: number; minutes: number };
const seeds: Seed[] = [
  { title: copy.agenda.seeds.morning, day: 0, hour: 7.5, minutes: 30 },
  { title: copy.agenda.seeds.canteen, day: 1, hour: 12, minutes: 30 },
  { title: copy.agenda.seeds.dentist, day: 3, hour: 17, minutes: 60 },
  { title: copy.agenda.seeds.parents, day: 4, hour: 18.5, minutes: 90 },
];

const place = (from: number, seed: Seed) =>
  from + seed.day * day + seed.hour * hour;

on(/^\/api\/workspaces\/[^/]+\/agenda$/, (url) => {
  const from = Date.parse(url.searchParams.get("from") ?? "");
  const items: AgendaItem[] = seeds.map((seed) => {
    const start = place(from, seed);
    return {
      kind: "event",
      title: seed.title,
      start: new Date(start).toISOString(),
      end: new Date(start + seed.minutes * 60_000).toISOString(),
      ref: null,
      status: null,
      count: 1,
    };
  });
  return { items };
});

const events: PlannedEvent[] = seeds.map((seed, i) => {
  const start = place(Date.parse("2026-03-09T00:00:00.000Z"), seed);
  return {
    id: `ev-${i}`,
    title: seed.title,
    description: copy.agenda.plannedDescription.replace("{title}", seed.title),
    location: null,
    participants: [],
    start: new Date(start).toISOString(),
    end: new Date(start + seed.minutes * 60_000).toISOString(),
    repeat: "none",
    agentMemberId: "m-minou",
    mine: true,
  };
});

on(/^\/api\/workspaces\/[^/]+\/planned-events$/, () => ({ events }));
