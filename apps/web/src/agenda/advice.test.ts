import type { AgendaItem } from "@felis/shared";
import { expect, test } from "vitest";
import { dayAdvice } from "./advice.ts";

const now = new Date(2026, 11, 14, 9);

function at(hour: number, minute = 0, title = "Revue"): AgendaItem {
  const start = new Date(2026, 11, 14, hour, minute);
  return {
    kind: "planned",
    title,
    start: start.toISOString(),
    end: new Date(start.getTime() + 3_600_000).toISOString(),
    ref: "e1",
    status: null,
    count: 1,
  };
}

test("a day without real events is free", () => {
  expect(dayAdvice([], now)).toEqual({ kind: "freeDay" });
  const run: AgendaItem = { ...at(10), kind: "run", title: "Routine" };
  expect(dayAdvice([run], now)).toEqual({ kind: "freeDay" });
});

test("a next event hours away leaves a free stretch", () => {
  const advice = dayAdvice([at(14)], now);
  expect(advice.kind).toBe("freeUntil");
  if (advice.kind === "freeUntil") expect(advice.at.getHours()).toBe(14);
});

test("an event within two hours is named with its time", () => {
  expect(dayAdvice([at(10, 30, "Marché")], now)).toEqual({
    kind: "next",
    at: new Date(2026, 11, 14, 10, 30),
    title: "Marché",
  });
});
