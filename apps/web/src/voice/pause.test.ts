import { expect, test } from "vitest";
import { createPauseDetector } from "./pause.ts";

/** Feeds levels every 100 ms; gives when the pause was found. */
function pauseAt(levels: number[]): number | undefined {
  const detector = createPauseDetector();
  const index = levels.findIndex((level, at) =>
    detector.listen(level, at * 100),
  );
  return index === -1 ? undefined : index * 100;
}
const during = (ms: number, level: number) =>
  Array.from({ length: ms / 100 }, () => level);

test("a sentence ends after a real pause, not between two words", () => {
  expect(
    pauseAt([
      ...during(1000, 0.002),
      ...during(800, 0.1),
      ...during(600, 0.002),
      ...during(500, 0.1),
      ...during(3000, 0.002),
    ]),
  ).toBe(4100);
});

test("nothing said, or only the noise of the room: no sentence", () => {
  expect(pauseAt(during(20_000, 0.002))).toBeUndefined();
  expect(pauseAt(during(20_000, 0.011))).toBeUndefined();
});
