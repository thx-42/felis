import type { AgendaItem } from "@felis/shared";
import { hueFor } from "../kit/hash-hue.ts";
import { isAutomation } from "./range.ts";

export type Column = { day: Date; items: AgendaItem[] };

/** Two things of the same name wear the same colour, day after day. */
export const itemHue = (item: AgendaItem) =>
  item.color ?? hueFor(item.title || item.kind);

export const itemKey = (item: AgendaItem) =>
  `${item.kind}-${item.ref}-${item.start}`;

export function clock(iso: string, language: string): string {
  return new Date(iso).toLocaleTimeString(language, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const isSameDay = (a: Date, b: Date) =>
  a.toDateString() === b.toDateString();

/** A planned event is opened to be changed; the rest is only read. */
export const editable = (item: AgendaItem) =>
  item.kind === "planned" && item.ref !== null && !isAutomation(item);

/** The hours drawn: the waking day, stretched to whatever starts before it. */
export function firstHour(columns: readonly Column[]): number {
  const starts = columns.flatMap(({ day, items }) =>
    items.map((item) => {
      const start = new Date(item.start);
      return start < day ? 0 : start.getHours();
    }),
  );
  return Math.min(7, ...starts);
}

export const capital = (text: string, language: string) =>
  text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
