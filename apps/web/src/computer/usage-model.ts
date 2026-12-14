import type { ComputerUsage } from "@felis/shared";

export type Metric = "time" | "memory" | "cpu";
export type Period = "week" | "month";

/** What one agent did over a period. */
export type AgentTotal = {
  agentId: string;
  /** Time at work, in milliseconds, and the part with its browser. */
  time: number;
  browser: number;
  /** Average memory while something ran, in MiB. */
  memory: number;
  /** Processor time, in milliseconds. */
  cpu: number;
};

/** One bar: a day, or a week named by its first day. */
export type Bar = { from: string; time: ReadonlyMap<string, number> };

const MIB = 1024 * 1024;
const WEEK = 7;

const lastDays = (usage: ComputerUsage, period: Period) =>
  period === "week" ? usage.days.slice(-WEEK) : usage.days;

/** Each agent's total over the period, the one that leads first. */
export function agentTotals(
  usage: ComputerUsage,
  agentIds: readonly string[],
  period: Period,
  metric: Metric = "time",
): AgentTotal[] {
  const days = new Set(lastDays(usage, period));
  return agentIds
    .map((agentId) => {
      const own = usage.entries.filter(
        (entry) => entry.agentId === agentId && days.has(entry.day),
      );
      const add = (of: (entry: (typeof own)[number]) => number) =>
        own.reduce((sum, entry) => sum + of(entry), 0);
      const awake = add((entry) => entry.awakeMs);
      // A day with little use weighs little in the average.
      const weighed = add((entry) => entry.memoryBytes * entry.awakeMs);
      return {
        agentId,
        time: add((entry) => entry.activeMs),
        browser: add((entry) => entry.browserMs),
        memory: awake === 0 ? 0 : weighed / awake / MIB,
        cpu: add((entry) => entry.cpuMs),
      };
    })
    .sort((left, right) => right[metric] - left[metric]);
}

/** The time at work of each agent, per day of the week or week of the month. */
export function usageBars(usage: ComputerUsage, period: Period): Bar[] {
  const days = lastDays(usage, period);
  const size = period === "week" ? 1 : WEEK;
  const bars: Bar[] = [];
  for (let start = 0; start < days.length; start += size) {
    const within = new Set(days.slice(start, start + size));
    const time = new Map<string, number>();
    for (const { day, agentId, activeMs } of usage.entries) {
      if (!within.has(day)) continue;
      time.set(agentId, (time.get(agentId) ?? 0) + activeMs);
    }
    bars.push({ from: days[start] ?? "", time });
  }
  return bars;
}
