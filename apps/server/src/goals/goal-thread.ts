import { and, asc, eq, isNotNull } from "drizzle-orm";
import { mayAnswer, ownerOfMember } from "../agents/personal-guard.ts";
import { openDmAt } from "../chat/dms.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { member, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireAgent } from "./goal-people.ts";
import { type GoalRow, goalOf, patchGoal } from "./goal-rows.ts";

/** The goal a part belongs to; itself when it is one. */
export function rootOf(db: Database, row: GoalRow): GoalRow {
  const root = goalOf(db, row.rootId);
  if (!root) throw new AppError("NOT_FOUND", "goals:errors.notFound");
  return root;
}

/**
 * The human whose private conversation with the agent holds the work: the one
 * the goal is for, else the agent's owner, else the first human there.
 */
function humanOf(db: Database, row: GoalRow, requester: string | null) {
  const humans = db
    .select({ id: member.id, userId: member.userId })
    .from(member)
    .where(
      and(eq(member.workspaceId, row.workspaceId), isNotNull(member.userId)),
    )
    .orderBy(asc(member.id))
    .all();
  const wanted = requester ?? ownerOfMember(db, row.ownerMemberId);
  const found = wanted
    ? humans.find((human) => human.userId === wanted)
    : humans[0];
  if (!found?.userId) throw new AppError("NOT_FOUND", "goals:errors.noHuman");
  return { id: found.id, userId: found.userId };
}

/**
 * Where a part's agent works: its own hidden thread, opened once. Every turn
 * checks again that the agent and the human are still there, and that a
 * personal agent still works for them (D-226).
 */
export function goalThread(db: Database, row: GoalRow) {
  const root = rootOf(db, row);
  const requester = root.requesterUserId;
  requireAgent(db, row.workspaceId, row.ownerMemberId);
  const human = humanOf(db, row, requester);
  if (!mayAnswer(db, row.ownerMemberId, requester)) {
    throw new AppError("AGENT_OWNER_ONLY", "goals:errors.ownerOnly");
  }
  if (row.threadId !== null) {
    return { id: row.threadId, humanId: human.id, requester };
  }
  const agentId = db
    .select({ id: member.agentId })
    .from(member)
    .where(eq(member.id, row.ownerMemberId))
    .get()?.id;
  if (!agentId) throw new AppError("NOT_FOUND", "goals:errors.noAgent");
  const { channelId } = openDmAt(db, human.userId, agentId, row.workspaceId);
  const id = newId();
  db.insert(thread)
    .values({
      id,
      channelId,
      title: row.title,
      hidden: true,
      forGoal: true,
      createdByMemberId: human.id,
      createdAt: new Date(),
    })
    .run();
  patchGoal(db, row.id, { threadId: id });
  return { id, humanId: human.id, requester };
}
