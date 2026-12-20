import type {
  AgentDetail,
  AgentFile,
  ApplyIdleReview,
  IdleReviewCard,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import type { Database } from "../db/database.ts";
import { agent, member, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { readAgentFile, writeAgentFile } from "./agent-store.ts";
import { loadAgentToChange } from "./create-agent.ts";

function memberIdOf(db: Database, agentId: string): string {
  const row = db
    .select({ id: member.id })
    .from(member)
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, member.workspaceId),
      ),
    )
    .where(eq(member.agentId, agentId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  return row.id;
}

function proposalOf(
  db: Database,
  agentId: string,
  messageId: string,
): IdleReviewCard {
  const row = db
    .select({ card: message.card })
    .from(message)
    .where(
      and(
        eq(message.id, messageId),
        eq(message.authorMemberId, memberIdOf(db, agentId)),
      ),
    )
    .get();
  const card = row ? readCard(row.card) : null;
  if (card?.kind !== "idle_review" || card.applied) {
    throw new AppError("NOT_FOUND", "agents:errors.profileProposalGone");
  }
  return card;
}

const changing = new Map<string, Promise<unknown>>();

async function change(
  db: Database,
  userId: string,
  agentId: string,
  input: ApplyIdleReview,
): Promise<AgentDetail> {
  const row = loadAgentToChange(db, userId, agentId);
  const proposal = input.messageId
    ? proposalOf(db, row.id, input.messageId)
    : undefined;
  const current = await readAgentFile(row.filePath);
  const { idleReview: _prev, ...header } = current.header;
  const file: AgentFile = {
    header: {
      ...header,
      ...(input.mode !== "active" ? { idleReview: input.mode } : {}),
    },
    body: current.body,
  };
  await writeAgentFile(row.filePath, file);
  if (proposal && input.messageId) {
    db.update(message)
      .set({ card: { ...proposal, mode: input.mode, applied: true } })
      .where(eq(message.id, input.messageId))
      .run();
  }
  return { id: row.id, workspaceId: row.workspaceId, file };
}

/** Applies a human-approved idle-review mode change to an agent's file. */
export function applyIdleReview(
  db: Database,
  userId: string,
  agentId: string,
  input: ApplyIdleReview,
): Promise<AgentDetail> {
  const before = changing.get(agentId) ?? Promise.resolve();
  const done = before.then(() => change(db, userId, agentId, input));
  const settled = done.catch(() => undefined);
  changing.set(agentId, settled);
  void settled.then(() => {
    if (changing.get(agentId) === settled) changing.delete(agentId);
  });
  return done;
}
