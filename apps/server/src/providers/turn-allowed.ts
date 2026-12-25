import type { provider } from "../db/schema.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";
import { requireAgentAllowed } from "./agent-cap.ts";
import { requireSpendAllowed } from "./spend.ts";
import { requireTurnAllowed } from "./token-cap.ts";

/** Every monthly limit a new turn meets: its agent's, its account's, its space's. */
export function requireWithinLimits(
  deps: Pick<ExecuteDeps, "db" | "pricing" | "notices">,
  job: Job,
  named: typeof provider.$inferSelect,
): void {
  const { db, pricing, notices } = deps;
  requireAgentAllowed(db, job.runId, job.agentMemberId);
  requireTurnAllowed(db, job.runId, named);
  requireSpendAllowed(
    {
      db,
      pricing,
      onNear: (workspaceId, spent, cap) =>
        notices?.account?.(workspaceId, { kind: "near", spent, cap }),
    },
    job.runId,
    named,
  );
}
