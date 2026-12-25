import type { AgentHeader, AiSettings } from "@felis/shared";
import { homeOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";
import type { CardAgent } from "./card-build.ts";

/** What the agent's space allows its agents to draw. */
export type UiPolicy = Pick<AiSettings, "checkUi" | "freePages">;

export function uiPolicyOf(db: Database, agentMemberId: string): UiPolicy {
  const { checkUi, freePages } = aiSettingsOf(db, homeOf(db, agentMemberId));
  return { checkUi, freePages };
}

/** The agent of a run, as the cards it draws need it. */
export function cardAgentOf(
  db: Database,
  job: { agentMemberId: string },
  header: AgentHeader,
) {
  return {
    memberId: job.agentMemberId,
    appearance: header.appearance,
    ui: uiPolicyOf(db, job.agentMemberId),
  } satisfies CardAgent;
}
