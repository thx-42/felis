import type { AgentHeartbeat } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { removeSchedules, setHeartbeatSchedule } from "./scheduler.ts";

/** Puts the agent's visits on the schedule as its file now says, or takes them off. */
export function followHeartbeat(
  db: Database,
  target: { workspaceId: string; memberId: string },
  heartbeat: AgentHeartbeat | null | undefined,
): void {
  removeSchedules(db, { kind: "heartbeat", refId: target.memberId });
  if (!heartbeat) return;
  const timezone = workspaceTimezone(db, target.workspaceId);
  setHeartbeatSchedule(db, {
    workspaceId: target.workspaceId,
    agentMemberId: target.memberId,
    heartbeat,
    timezone,
    now: new Date(),
  });
}
