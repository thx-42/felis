import type { ActivityAllowedBy } from "@felis/shared";
import {
  type Masker,
  recordChange,
  requesterMemberOf,
} from "../activity/record.ts";
import type { Database } from "../db/database.ts";

/** Who writes a card or a circle: a human through the API, or an agent tool. */
export type CardActor = {
  db: Database;
  workspaceId: string;
  /** The member who writes, human or agent. */
  memberId: string;
  masker: Masker;
  /** Set when an agent writes from a run's tool call. */
  agent?:
    | { runId?: string | undefined; toolCallId?: string | undefined }
    | undefined;
  /** The data folder, when document headers must follow a card. */
  dataDir?: string | undefined;
};

export type CardLogEntry = {
  objectType?: string | undefined;
  objectId: string;
  summaryKey: string;
  summaryParams: Record<string, string>;
  before?: unknown;
  after?: unknown;
};

/** Every write on people's cards and circles is one line of the log (D-295). */
export function logCardChange(actor: CardActor, entry: CardLogEntry): void {
  const common = {
    workspaceId: actor.workspaceId,
    kind: "people" as const,
    objectType: entry.objectType ?? "card",
    objectId: entry.objectId,
    summaryKey: entry.summaryKey,
    summaryParams: entry.summaryParams,
    ...(entry.before !== undefined && { before: entry.before }),
    ...(entry.after !== undefined && { after: entry.after }),
  };
  if (actor.agent) {
    recordChange(actor.db, actor.masker, {
      ...common,
      agentMemberId: actor.memberId,
      forMemberId: requesterMemberOf(
        actor.db,
        actor.agent.runId,
        actor.workspaceId,
      ),
      allowedBy: { type: "rule" },
      toolCallId: actor.agent.toolCallId,
    });
    return;
  }
  const allowedBy: ActivityAllowedBy | null = null;
  recordChange(actor.db, actor.masker, {
    ...common,
    agentMemberId: null,
    forMemberId: actor.memberId,
    allowedBy,
  });
}
