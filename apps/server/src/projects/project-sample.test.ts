import { describe, expect, test } from "vitest";
import { cpuPercent, parseReading } from "./project-sample.ts";

describe("parseReading", () => {
  test("reads the cgroup counters and the workspace disk", () => {
    const out = [
      "usage_usec 4200000",
      "3329916928",
      "/dev/vda1 20971520 11953152 9018368 57% /workspace",
    ].join("\n");
    expect(parseReading(out)).toEqual({
      cpuMicros: 4_200_000,
      memoryBytes: 3_329_916_928,
      diskUsedBytes: 11_953_152 * 1024,
    });
  });

  test("a folder project prints no cgroup: only the disk is known", () => {
    expect(
      parseReading("/dev/disk3s1 976490576 400000000 500000000 45% /"),
    ).toEqual({
      cpuMicros: null,
      memoryBytes: null,
      diskUsedBytes: 400_000_000 * 1024,
    });
  });
});

describe("cpuPercent", () => {
  test("two CPUs used one second each over one second is half of four CPUs", () => {
    expect(
      cpuPercent(
        { cpuMicros: 0, at: 0 },
        { cpuMicros: 2_000_000, at: 1000 },
        4,
      ),
    ).toBeCloseTo(50);
  });

  test("a counter that went back (container restarted) reads zero", () => {
    expect(
      cpuPercent(
        { cpuMicros: 9_000_000, at: 0 },
        { cpuMicros: 1000, at: 60_000 },
        2,
      ),
    ).toBe(0);
  });
});
