import { expect, test } from "vitest";
import { chartColor, densities, ditherFill } from "./dither.tsx";

test("each shade of each colour has a pattern of its own, whose address a browser can read", () => {
  const fills = Object.values(chartColor).flatMap((color) =>
    densities.map((density) => ditherFill(color, density)),
  );
  for (const fill of fills) expect(fill).toMatch(/^url\(#[\w-]+\)$/);
  expect(new Set(fills).size).toBe(fills.length);
});
