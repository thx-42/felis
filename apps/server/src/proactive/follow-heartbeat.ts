import type { AgentHeader } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { visitsOf } from "./quiet-hours.ts";
import { setHeartbeatSchedule } from "./recurring-schedules.ts";
import { removeSchedules } from "./scheduler.ts";

/** Puts the agent's visits on the schedule as its file now says, or takes them off. */
export function followHeartbeat(
  db: Database,
  target: { workspaceId: string; memberId: string },
  header: Pick<AgentHeader, "heartbeat" | "quietNights"> | null,
): void {
  const heartbeat = header && visitsOf(header);
  if (!heartbeat) {
    removeSchedules(db, { kind: "heartbeat", refId: target.memberId });
    return;
  }
  const timezone = workspaceTimezone(db, target.workspaceId);
  setHeartbeatSchedule(db, {
    workspaceId: target.workspaceId,
    agentMemberId: target.memberId,
    heartbeat,
    timezone,
    now: new Date(),
  });
}
