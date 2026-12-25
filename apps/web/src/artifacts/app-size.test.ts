// An app's frame never overflows the room it is given.
import { expect, test } from "vitest";
import { appSizes, frameFor } from "./app-size.ts";

test.each([
  { w: 640, h: 420 },
  { w: 1500, h: 900 },
])("every size stays inside a room of $w × $h", (room) => {
  for (const size of appSizes) {
    const frame = frameFor(size, room);
    expect(frame.w * frame.scale).toBeLessThanOrEqual(room.w + 1);
    expect(frame.h * frame.scale).toBeLessThanOrEqual(room.h + 1);
  }
});

test("by default the app takes all the room", () => {
  expect(frameFor("fit", { w: 911, h: 533 })).toEqual({
    w: 911,
    h: 533,
    scale: 1,
  });
});

test("a computer's screen is shown whole, smaller, in a narrow room", () => {
  expect(frameFor("desktop", { w: 640, h: 420 })).toMatchObject({
    w: 1280,
    scale: 0.5,
  });
});
