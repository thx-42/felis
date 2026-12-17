import { expect, test } from "vitest";
import { fit } from "./board-fit.ts";
import { clock } from "./use-timeline.ts";

test("a time reads as minutes, two-digit seconds and tenths", () => {
  expect(clock(0)).toBe("0:00.0");
  expect(clock(3240)).toBe("0:03.2");
  expect(clock(61500)).toBe("1:01.5");
  // Tenths are cut, not rounded: the end is never announced early.
  expect(clock(59999)).toBe("0:59.9");
});

test("a board larger than the screen is scaled down to hold in it", () => {
  // A 1080×1350 poster on a 1440×900 screen: its height decides.
  expect(fit(1080, 1350, 1440, 900, 32)).toBeCloseTo(836 / 1350);
  // A phone board on a phone-sized screen: its width decides.
  expect(fit(390, 844, 390, 844, 32)).toBeCloseTo(326 / 390);
});

test("a board smaller than the screen keeps its true size", () => {
  expect(fit(390, 844, 1440, 1000, 32)).toBe(1);
  expect(fit(400, 300, 1440, 900, 32)).toBe(1);
});

test("a screen not measured yet shows nothing rather than a mirrored board", () => {
  expect(fit(1080, 1350, 0, 0, 32)).toBe(0);
});
