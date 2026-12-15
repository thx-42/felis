import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { agent, agentGroup, boardColumn, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { WakeDeps } from "../proactive/agent-wakes.ts";
import { hiddenAsk } from "../proactive/hidden-ask.ts";
import { hiddenThread } from "../proactive/hidden-thread.ts";
import { nothing } from "../proactive/nodes/agent-node.ts";
import type { DueSchedule } from "../proactive/scheduler.ts";
import { runOutcome } from "../runs/outcome.ts";
import { addComment } from "./board-cards.ts";
import { findCard, readCard } from "./board-read.ts";
import { handleOfMember } from "./board-tool-people.ts";
import { stillConcerned } from "./card-wakes.ts";

const payloadSchema = z.object({
  cardId: z.string(),
  reason: z.enum(["assigned", "group", "comment"]),
  by: z.string(),
  group: z.string().optional(),
});

type Payload = z.infer<typeof payloadSchema>;

/**
 * The human whose private conversation the agent works in: the one who acted,
 * else the card's author, else the first human there. A personal agent works
 * with its own human only.
 */
function humanFor(deps: WakeDeps, due: DueSchedule, payload: Payload) {
  const { db } = deps;
  const card = findCard(db, due.workspaceId, payload.cardId);
  const owner = db
    .select({ owner: agent.ownerUserId, agentId: agent.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.id, due.refId), isNull(agent.retiredAt)))
    .get();
  if (!owner) return undefined;
  const humans = db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(
      and(eq(member.workspaceId, due.workspaceId), isNotNull(member.userId)),
    )
    .orderBy(asc(member.id))
    .all()
    .filter((row) => owner.owner === null || row.userId === owner.owner);
  const found =
    humans.find((row) => row.id === payload.by) ??
    humans.find((row) => row.id === card.createdByMemberId) ??
    humans[0];
  if (!found?.userId) return undefined;
  return { id: found.id, userId: found.userId, agentId: owner.agentId };
}

/** What the agent is told: the card, why it is woken, and how to answer. */
function askOf(deps: WakeDeps, due: DueSchedule, payload: Payload): string {
  const { db } = deps;
  const locale = workspaceLocale(db, due.workspaceId);
  const card = readCard(db, due.workspaceId, payload.cardId);
  const column =
    db
      .select({ name: boardColumn.name })
      .from(boardColumn)
      .where(eq(boardColumn.id, card.columnId))
      .get()?.name ?? "";
  const group = payload.group
    ? (db
        .select({ name: agentGroup.name })
        .from(agentGroup)
        .where(eq(agentGroup.id, payload.group))
        .get()?.name ?? "")
    : "";
  const comment = card.activity.findLast((one) => one.kind === "comment");
  return translate(locale, `runs:model.board.wake.${payload.reason}`, {
    title: card.title,
    id: card.id,
    column,
    group,
    by: `@${handleOfMember(db, payload.by)}`,
    comment: comment?.kind === "comment" ? comment.body : "",
    nothing,
  });
}

/** An agent is given a card, or told of a comment on it: it works on it (D-132). */
export async function cardWake(
  deps: WakeDeps,
  due: DueSchedule,
): Promise<void> {
  const payload = payloadSchema.safeParse(due.payload);
  let human: ReturnType<typeof humanFor>;
  try {
    human = payload.success ? humanFor(deps, due, payload.data) : undefined;
  } catch (error) {
    if (!(error instanceof AppError && error.code === "NOT_FOUND")) throw error;
    human = undefined;
  }
  if (
    !payload.success ||
    !human ||
    !stillConcerned(deps.db, due.workspaceId, due.refId, payload.data)
  ) {
    deps.logger.warn(
      { scheduleId: due.id },
      "card wake dropped: card, assignment, agent or human gone",
    );
    return;
  }
  const { db } = deps;
  const work = hiddenThread(db, {
    userId: human.userId,
    humanMemberId: human.id,
    agentId: human.agentId,
    locale: workspaceLocale(db, due.workspaceId),
    at: due.workspaceId,
  });
  hiddenAsk(db, work.id, human.id, askOf(deps, due, payload.data));
  const runId = await deps.runs.work(work.id, due.refId);
  const done = runOutcome(db, runId);
  if (done.status === "waiting") await deps.runs.cancel(runId);
  if (done.status === "done" && done.reply && done.reply !== nothing) {
    addComment(db, due.workspaceId, due.refId, payload.data.cardId, done.reply);
  }
  deps.notify(due.workspaceId);
}
