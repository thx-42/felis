import { expect, test } from "vitest";
import { gazeOffset } from "./cat-gaze.ts";

const bounds = { left: 20, top: 10, width: 36, height: 36 };

test("keeps the gaze centered when the pointer is at the avatar center", () => {
  expect(gazeOffset(38, 10 + 36 * 0.535, bounds, 0.35, 0.28)).toEqual({
    x: 0,
    y: 0,
  });
});

test("bounds classic and minimal gaze movement in SVG coordinates", () => {
  const classic = gazeOffset(38, 10, bounds, 0.35, 0.28);
  const minimal = gazeOffset(38, 10, bounds, 0.82, 0.61);

  expect(classic).toEqual({ x: 0, y: -0.28 });
  expect(minimal).toEqual({ x: 0, y: -0.61 });
  expect(gazeOffset(200, 200, bounds, 0.35, 0.28)).toEqual({ x: 0, y: 0 });
});

test("tracks nearby pointers outside the avatar without scaling the SVG offset", () => {
  const y = bounds.top + bounds.height * 0.535;
  const near = gazeOffset(65, y, bounds, 0.35, 0.28);
  expect(near).toEqual({ x: 0.35, y: 0 });
  expect(
    gazeOffset(
      650,
      y * 10,
      { left: 200, top: 100, width: 360, height: 360 },
      0.35,
      0.28,
    ).x,
  ).toBeCloseTo(near.x);
  expect(gazeOffset(86, y, bounds, 0.35, 0.28).x).toBeLessThan(near.x);
});
