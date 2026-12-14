import type { ComputerUsage } from "@felis/shared";
import { expect, test } from "vitest";
import { agentTotals, usageBars } from "./usage-model.ts";

const days = Array.from(
  { length: 28 },
  (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`,
);
const MIB = 1024 * 1024;
const entry = (
  agentId: string,
  day: string,
  activeMs: number,
  rest: Partial<ComputerUsage["entries"][number]> = {},
) => ({
  agentId,
  day,
  activeMs,
  browserMs: 0,
  cpuMs: 0,
  awakeMs: activeMs,
  memoryBytes: 100 * MIB,
  ...rest,
});

const usage: ComputerUsage = {
  days,
  entries: [
    entry("milo", "2026-11-28", 1000, { cpuMs: 5 }),
    entry("milo", "2026-11-22", 500),
    entry("milo", "2026-11-01", 9000),
    entry("nox", "2026-11-28", 3000, { cpuMs: 1 }),
    entry("nox", "2026-11-27", 1000, { memoryBytes: 500 * MIB }),
  ],
};

test("ranks the agents by what is asked, over the period asked", () => {
  const ranked = (...args: ["week" | "month", "time" | "memory" | "cpu"]) =>
    agentTotals(usage, ["milo", "nox", "ada"], ...args).map(
      (total) => total.agentId,
    );
  expect(ranked("week", "time")).toEqual(["nox", "milo", "ada"]);
  expect(ranked("month", "time")).toEqual(["milo", "nox", "ada"]);
  expect(ranked("week", "cpu")).toEqual(["milo", "nox", "ada"]);
});

test("averages memory by the time it was taken", () => {
  const [nox] = agentTotals(usage, ["nox"], "week");
  expect(nox).toMatchObject({ time: 4000, memory: 200 });
});

test("cuts a month into four weeks, the week into days", () => {
  const month = usageBars(usage, "month");
  expect(month.map((bar) => bar.from)).toEqual([
    "2026-11-01",
    "2026-11-08",
    "2026-11-15",
    "2026-11-22",
  ]);
  expect(month[3]?.time.get("milo")).toBe(1500);
  expect(usageBars(usage, "week")).toHaveLength(7);
});
