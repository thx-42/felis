import type { AgentHeartbeat } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";
import { removeSchedules, setHeartbeatSchedule } from "./scheduler.ts";

/** Puts the agent's visits on the schedule as its file now says, or takes them off. */
export function followHeartbeat(
  db: Database,
  target: { workspaceId: string; memberId: string },
  heartbeat: AgentHeartbeat | null | undefined,
): void {
  removeSchedules(db, { kind: "heartbeat", refId: target.memberId });
  if (!heartbeat) return;
  const timezone =
    db
      .select({ timezone: workspace.timezone })
      .from(workspace)
      .where(eq(workspace.id, target.workspaceId))
      .get()?.timezone ?? "UTC";
  setHeartbeatSchedule(db, {
    workspaceId: target.workspaceId,
    agentMemberId: target.memberId,
    heartbeat,
    timezone,
    now: new Date(),
  });
}
