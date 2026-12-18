import { expect, test } from "vitest";
import { dayAt, makePlot } from "./stacked-chart.tsx";

test("the hovered day is the one under the pointer, not one to its left", () => {
  const plot = makePlot(500, 230, 5, 100);
  const under = (day: number) => plot.x(day) - plot.left;
  expect([0, 1, 2, 3, 4].map((day) => dayAt(plot, 4, under(day)))).toEqual([
    0, 1, 2, 3, 4,
  ]);
  expect(dayAt(plot, 4, -10)).toBe(0);
  expect(dayAt(plot, 4, 10_000)).toBe(4);
});
