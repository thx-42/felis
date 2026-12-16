import { parse } from "acorn";
import { expect, test } from "vitest";
import { withEditor } from "./editor-script.ts";
import { span, timeline } from "./timeline-script.ts";

test("a timeline's round is the longest animation, one round when infinite", () => {
  expect(span([])).toBe(0);
  expect(
    span([
      { delay: 200, duration: 1000, iterations: 2 },
      { delay: 0, duration: 1500, iterations: 1 },
    ]),
  ).toBe(2200);
  expect(span([{ delay: 500, duration: 800, iterations: Infinity }])).toBe(
    1300,
  );
  expect(span([{ delay: 0, duration: 30000, iterations: 20 }])).toBe(60000);
});

test("the timeline browser script parses as a valid script", () => {
  expect(() =>
    parse(timeline, { ecmaVersion: "latest", sourceType: "script" }),
  ).not.toThrow();
});

test("a board carries the timeline script before </body>", () => {
  const page = withEditor("<html><body><p>x</p></body></html>");
  const at = page.indexOf('kind: "timeline"');
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(page.indexOf("</body>"));
});
