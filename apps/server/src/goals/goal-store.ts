import { defaultGoalTurns, type GoalStatus } from "@felis/shared";
import { and, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { handleOfMember } from "../board/board-tool-people.ts";
import { isClosed as isClosedRoom } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  boardCard,
  boardColumn,
  channel,
  goal,
  goalMessage,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { dropGoalCard, moveGoalCard, openCard } from "./goal-card.ts";
import type { InCharge } from "./goal-people.ts";
import {
  type GoalRow,
  goalOfThread,
  isClosed,
  patchGoal,
  requireGoal,
  setCriteria,
  treeOf,
  wakeGoal,
} from "./goal-rows.ts";

export type NewGoal = {
  workspaceId: string;
  title: string;
  objective: string;
  criteria: readonly string[];
  inCharge: InCharge;
  by: string;
  requesterUserId: string | null;
  /** The agent whose power says whether a human has to launch it. */
  launcher?: string | undefined;
  /** The human who launches it right away. */
  approvedBy?: string | undefined;
  status: GoalStatus;
  maxTurns?: number | undefined;
  /** The goal or part it belongs to. */
  parent?: GoalRow | undefined;
  cardId?: string | undefined;
  /** The conversation it was born in. */
  threadId?: string | undefined;
};

/** The closed room a conversation is in, or the goal worked on there. */
export function closedRoomOf(
  db: Database,
  threadId: string | undefined,
): string | null {
  if (threadId === undefined) return null;
  const working = goalOfThread(db, threadId);
  if (working) return working.roomId;
  const row = db
    .select({ channel })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(thread.id, threadId))
    .get();
  return row && isClosedRoom(db, row.channel) ? row.channel.id : null;
}

export function insertGoal(db: Database, input: NewGoal): GoalRow {
  const id = newId();
  db.transaction(() => {
    db.insert(goal)
      .values({
        id,
        workspaceId: input.workspaceId,
        parentId: input.parent?.id ?? null,
        rootId: input.parent?.rootId ?? id,
        cardId: input.cardId ?? null,
        roomId: input.parent?.roomId ?? closedRoomOf(db, input.threadId),
        title: input.title,
        objective: input.objective,
        ownerMemberId: input.inCharge.memberId,
        groupId: input.inCharge.groupId,
        createdByMemberId: input.by,
        launcherMemberId: input.launcher ?? null,
        requesterUserId: input.requesterUserId,
        approvedBy: input.approvedBy ?? null,
        status: input.status,
        maxTurns: input.maxTurns ?? defaultGoalTurns,
        due: input.status === "active",
        createdAt: new Date(),
      })
      .run();
    setCriteria(db, id, input.criteria);
    const row = requireGoal(db, input.workspaceId, id);
    if (input.parent === undefined && input.status !== "proposed") {
      openCard(db, row);
      const placed = requireGoal(db, input.workspaceId, id);
      if (input.status === "active") moveGoalCard(db, placed, "started");
    }
  });
  return requireGoal(db, input.workspaceId, id);
}

/** The goal a card carries, still open or the last one it had. */
export function goalOnCard(db: Database, cardId: string): GoalRow | undefined {
  return db
    .select()
    .from(goal)
    .where(eq(goal.cardId, cardId))
    .orderBy(desc(goal.id))
    .get();
}

/** The card's agents are at work on its goal: nothing else wakes them. */
export function openGoalOnCard(db: Database, cardId: string) {
  return db
    .select()
    .from(goal)
    .where(
      and(
        eq(goal.cardId, cardId),
        notInArray(goal.status, ["done", "refused", "stopped"]),
      ),
    )
    .get();
}

const notNow = () => new AppError("INVALID_REQUEST", "goals:errors.notNow");

/** The goals still open on a board's cards, or born in a closed room. */
export function openGoalsIn(
  db: Database,
  place: { boardId: string } | { roomId: string },
): GoalRow[] {
  const here =
    "roomId" in place
      ? eq(goal.roomId, place.roomId)
      : inArray(
          goal.cardId,
          db
            .select({ id: boardCard.id })
            .from(boardCard)
            .innerJoin(boardColumn, eq(boardColumn.id, boardCard.columnId))
            .where(eq(boardColumn.boardId, place.boardId)),
        );
  return db
    .select()
    .from(goal)
    .where(and(here, isNull(goal.parentId)))
    .all()
    .filter((row) => !isClosed(row));
}

/** A human launches it, and every turn then works for them. */
export function launchGoal(db: Database, row: GoalRow, userId: string | null) {
  if (row.parentId !== null || row.status !== "approval") throw notNow();
  patchGoal(db, row.id, {
    status: "active",
    due: true,
    ...(userId !== null && { requesterUserId: userId, approvedBy: userId }),
  });
  moveGoalCard(db, row, "started");
}

export function refuseGoal(db: Database, row: GoalRow): void {
  if (!["approval", "proposed"].includes(row.status)) throw notNow();
  patchGoal(db, row.id, { status: "refused", endedAt: new Date() });
  dropGoalCard(db, row);
}

/** Ends a goal or a part, with every part still open under it. */
export function closeGoal(
  db: Database,
  row: GoalRow,
  status: "done" | "stopped",
): void {
  const tree = treeOf(db, row.rootId);
  const under = new Set([row.id]);
  for (const one of tree) {
    if (one.parentId !== null && under.has(one.parentId)) under.add(one.id);
  }
  const now = new Date();
  for (const one of tree) {
    if (!under.has(one.id) || isClosed(one)) continue;
    patchGoal(db, one.id, {
      status: one.id === row.id ? status : "stopped",
      due: false,
      runId: null,
      endedAt: now,
    });
  }
  if (row.parentId === null && status === "done") moveGoalCard(db, row, "done");
}

/** The agents on the goal, the one in charge first. */
export function teamOf(db: Database, rootId: string): string[] {
  const parts = treeOf(db, rootId).filter(
    (one) => one.status !== "refused" && one.status !== "stopped",
  );
  return [...new Set(parts.map((one) => one.ownerMemberId))];
}

/** Those of the team a text names by @handle. */
export function namedIn(db: Database, rootId: string, text: string): string[] {
  const words = new Set(
    [...text.matchAll(/@([a-z][a-z0-9_]*)/gi)].map((found) =>
      (found[1] ?? "").toLowerCase(),
    ),
  );
  return teamOf(db, rootId).filter((id) =>
    words.has(handleOfMember(db, id).toLowerCase()),
  );
}

/** Whether a word to its agent gives it a turn now. */
export const mayWake = (part: GoalRow) =>
  part.status === "active" || part.status === "waiting";

/** Writes in the team's discussion, and wakes those it is for. */
export function sayToTeam(
  db: Database,
  rootId: string,
  input: { by: string; text: string; to: readonly string[] },
): void {
  db.insert(goalMessage)
    .values({
      id: newId(),
      goalId: rootId,
      authorMemberId: input.by,
      bodyMd: input.text,
      createdAt: new Date(),
    })
    .run();
  for (const part of treeOf(db, rootId)) {
    if (!mayWake(part) || part.ownerMemberId === input.by) continue;
    if (input.to.includes(part.ownerMemberId)) wakeGoal(db, part.id);
  }
}
