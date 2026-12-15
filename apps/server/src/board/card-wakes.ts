import type { CardAssignee } from "@felis/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  agent,
  agentGroup,
  boardCard,
  cardAssignee,
  member,
  schedule,
} from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { openGoalOnCard } from "../goals/goal-store.ts";

export type CardWakeReason = "assigned" | "group" | "comment";

type Target = { memberId: string; reason: CardWakeReason; group?: string };

/** The agents among the assignees: a group stands for its chief. */
function targetsOf(
  db: Database,
  workspaceId: string,
  assignees: readonly CardAssignee[],
  reason: "assigned" | "comment",
): Target[] {
  const groupIds = assignees.flatMap((one) =>
    one.kind === "group" ? [one.groupId] : [],
  );
  const chiefs =
    groupIds.length === 0
      ? []
      : db
          .select({ id: agentGroup.id, chief: agentGroup.chiefMemberId })
          .from(agentGroup)
          .where(
            and(
              eq(agentGroup.workspaceId, workspaceId),
              inArray(agentGroup.id, groupIds),
            ),
          )
          .all();
  const wanted: Target[] = [
    ...assignees.flatMap((one) =>
      one.kind === "member" ? [{ memberId: one.memberId, reason }] : [],
    ),
    ...chiefs.flatMap((row) =>
      row.chief
        ? [
            {
              memberId: row.chief,
              reason: reason === "assigned" ? ("group" as const) : reason,
              group: row.id,
            },
          ]
        : [],
    ),
  ];
  if (wanted.length === 0) return [];
  const agents = new Set(
    db
      .select({ id: member.id })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(
        and(
          inArray(
            member.id,
            wanted.map((one) => one.memberId),
          ),
          isNull(agent.retiredAt),
        ),
      )
      .all()
      .map((row) => row.id),
  );
  return wanted.filter((one) => agents.has(one.memberId));
}

/** A wake already waiting for this agent and card: one is enough. */
function pending(db: Database, memberId: string, cardId: string): boolean {
  return db
    .select({ payload: schedule.payload })
    .from(schedule)
    .where(and(eq(schedule.kind, "card"), eq(schedule.refId, memberId)))
    .all()
    .some((row) => row.payload?.cardId === cardId);
}

/**
 * Puts a wake on the schedule for each agent the card now concerns (D-132):
 * newly assigned, or told of a human's comment. Whoever acted is not woken.
 */
export function scheduleCardWakes(
  db: Database,
  input: {
    workspaceId: string;
    cardId: string;
    by: string;
    assignees: readonly CardAssignee[];
    reason: "assigned" | "comment";
  },
): void {
  // Its agents are at work on the card's goal: turns wake them (D-232).
  if (openGoalOnCard(db, input.cardId)) return;
  const targets = targetsOf(
    db,
    input.workspaceId,
    input.assignees,
    input.reason,
  ).filter((one) => one.memberId !== input.by);
  if (targets.length === 0) return;
  const timezone = workspaceTimezone(db, input.workspaceId);
  const now = new Date();
  for (const target of targets) {
    if (pending(db, target.memberId, input.cardId)) continue;
    db.insert(schedule)
      .values({
        id: newId(),
        workspaceId: input.workspaceId,
        kind: "card",
        refId: target.memberId,
        timezone,
        payload: {
          cardId: input.cardId,
          reason: target.reason,
          by: input.by,
          ...(target.group ? { group: target.group } : {}),
        },
        nextAt: now,
        createdAt: now,
      })
      .run();
  }
}

/**
 * Whether a wake still concerns its agent when it comes: the card open, with
 * no goal on it, and the agent still assigned, or chief of a group that is.
 * An assignment removed meanwhile wakes no one.
 */
export function stillConcerned(
  db: Database,
  workspaceId: string,
  memberId: string,
  wake: { cardId: string; group?: string | undefined },
): boolean {
  const card = db
    .select({ archivedAt: boardCard.archivedAt })
    .from(boardCard)
    .where(
      and(
        eq(boardCard.id, wake.cardId),
        eq(boardCard.workspaceId, workspaceId),
      ),
    )
    .get();
  if (!card || card.archivedAt !== null) return false;
  if (openGoalOnCard(db, wake.cardId)) return false;
  const assignees: CardAssignee[] = db
    .select()
    .from(cardAssignee)
    .where(eq(cardAssignee.cardId, wake.cardId))
    .all()
    .flatMap((row): CardAssignee[] =>
      row.memberId !== null
        ? [{ kind: "member", memberId: row.memberId }]
        : row.groupId !== null
          ? [{ kind: "group", groupId: row.groupId }]
          : [],
    );
  return targetsOf(db, workspaceId, assignees, "assigned").some(
    (one) => one.memberId === memberId && one.group === wake.group,
  );
}
