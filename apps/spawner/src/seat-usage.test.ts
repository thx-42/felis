import { expect, test } from "vitest";
import { parseSeatUsage } from "./seat-usage.ts";

test("adds up the two users of each seat, and tells whose browser runs", () => {
  const output = [
    "20002 1000 50 bash",
    "20003 2000 150 chromium",
    "20004 500 10 my (odd) name",
    "",
  ].join("\n");
  expect(parseSeatUsage(output)).toEqual([
    { seat: 1, memoryBytes: 3000 * 1024, cpuMs: 2000, browser: true },
    { seat: 2, memoryBytes: 500 * 1024, cpuMs: 100, browser: false },
  ]);
});
