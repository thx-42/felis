import { expect, test } from "vitest";
import type { Frame } from "./capture.ts";
import { InputError, perform } from "./input.ts";

const frame: Frame = {
  x: 100,
  y: 200,
  scale: 1,
  width: 100,
  height: 50,
};

test("a click outside the last screenshot is refused", () => {
  expect(() =>
    perform(
      { kind: "click", x: 100, y: 0, button: "left", double: false },
      frame,
    ),
  ).toThrow(InputError);
  expect(() =>
    perform(
      { kind: "click", x: -1, y: 0, button: "left", double: false },
      frame,
    ),
  ).toThrow(InputError);
});

test("a scroll outside the last screenshot is refused", () => {
  expect(() => perform({ kind: "scroll", x: 0, y: 50, dy: 1 }, frame)).toThrow(
    InputError,
  );
});
