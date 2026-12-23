import type { AgentHeader, AgentHeartbeat } from "@felis/shared";
import { insideHours } from "./schedule-times.ts";

type Hours = { from: string; to: string };

/** The hours an agent that never works at night may start something in. */
const day: Hours = { from: "07:00", to: "21:00" };
const momentHours: Record<"morning" | "evening", Hours> = {
  morning: { from: "07:00", to: "10:00" },
  evening: { from: "18:00", to: "21:00" },
};

/** Its visits as they really happen: by day only when its nights are quiet. */
export function visitsOf(
  header: Pick<AgentHeader, "heartbeat" | "quietNights">,
): AgentHeartbeat | undefined {
  const { heartbeat, quietNights } = header;
  // Hours a human wrote say more than the general rule.
  const written = heartbeat?.from !== undefined && heartbeat.to !== undefined;
  if (!heartbeat || !quietNights || written) return heartbeat;
  return { ...heartbeat, ...day };
}

/** Whether it may take the initiative now, in the workspace's time. */
export function mayTakeInitiative(
  header: Pick<AgentHeader, "initiativeWhen" | "quietNights">,
  timezone: string,
  now: Date,
): boolean {
  const { initiativeWhen, quietNights } = header;
  if (initiativeWhen) {
    return insideHours(now, timezone, momentHours[initiativeWhen]);
  }
  return !quietNights || insideHours(now, timezone, day);
}
