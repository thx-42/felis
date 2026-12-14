import type { ComputerAgent, WorkspaceComputer } from "@felis/shared";
import { i18n } from "../i18n/i18n.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function unit(value: number, name: "minute" | "hour" | "day"): string {
  return new Intl.NumberFormat(i18n.language, {
    style: "unit",
    unit: name,
    unitDisplay: "short",
  }).format(value);
}

/** Time spent, such as « 14 h 20 min ». */
export function spentText(ms: number): string {
  const minutes = Math.round(ms / MINUTE);
  const hours = Math.floor(minutes / 60);
  const left = minutes % 60;
  if (hours === 0) return unit(left, "minute");
  return left === 0
    ? unit(hours, "hour")
    : `${unit(hours, "hour")} ${unit(left, "minute")}`;
}

/** How long ago, in its largest unit; at least a minute. */
export function agoText(at: number, now = Date.now()): string {
  const ms = now - at;
  if (ms >= 24 * HOUR) return unit(Math.floor(ms / (24 * HOUR)), "day");
  if (ms >= HOUR) return unit(Math.floor(ms / HOUR), "hour");
  return unit(Math.max(1, Math.floor(ms / MINUTE)), "minute");
}

/** A number of MiB, in GB once there are that many. */
export function memoryText(megabytes: number): string {
  const big = megabytes >= 1024;
  return new Intl.NumberFormat(i18n.language, {
    style: "unit",
    unit: big ? "gigabyte" : "megabyte",
    unitDisplay: "short",
    maximumFractionDigits: big ? 1 : 0,
  }).format(big ? megabytes / 1024 : megabytes);
}

export function computerName(
  computer: Pick<WorkspaceComputer, "name" | "number">,
): string {
  return (
    computer.name ??
    i18n.t("computer:computers.number", { number: computer.number })
  );
}

export type SeatTone = "busy" | "on" | "wait" | "moon";

/** What an agent does in a computer, in a few words. */
export function seatText(agent: ComputerAgent): {
  tone: SeatTone;
  text: string;
} {
  if (agent.takenOver) {
    return { tone: "wait", text: i18n.t("computer:state.held") };
  }
  if (agent.state === "waiting") {
    return { tone: "wait", text: i18n.t("computer:state.waiting") };
  }
  if (agent.state === "working") {
    const open = agent.activity ?? "terminal";
    return { tone: "busy", text: i18n.t(`computer:state.${open}`) };
  }
  if (agent.state === "awake") {
    return { tone: "on", text: i18n.t("computer:state.awake") };
  }
  return {
    tone: "moon",
    text:
      agent.asleepSince === null
        ? i18n.t("computer:state.asleep")
        : i18n.t("computer:state.asleepSince", {
            time: agoText(agent.asleepSince),
          }),
  };
}
