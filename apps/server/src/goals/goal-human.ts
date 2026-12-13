import type { UpdateGoal } from "@felis/shared";
import { eq } from "drizzle-orm";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { mayAnswer } from "../agents/personal-guard.ts";
import { handleOfMember } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { moveGoalCard } from "./goal-card.ts";
import { inChargeOf } from "./goal-people.ts";
import { type GoalRow, patchGoal, setCriteria } from "./goal-rows.ts";
import { namedIn, sayToTeam } from "./goal-store.ts";

const notNow = () => new AppError("INVALID_REQUEST", "goals:errors.notNow");

/** A human changes a goal before launching it. */
export function changeGoal(
  db: Database,
  row: GoalRow,
  input: UpdateGoal,
  userId: string,
): void {
  if (row.status !== "approval") throw notNow();
  const inCharge =
    input.assignee && inChargeOf(db, row.workspaceId, input.assignee);
  if (inCharge && !mayAnswer(db, inCharge.memberId, userId)) {
    throw new AppError("AGENT_OWNER_ONLY", "goals:errors.ownerOnly");
  }
  db.transaction(() => {
    if (input.criteria) setCriteria(db, row.id, input.criteria);
    const { title, objective, maxTurns } = input;
    patchGoal(db, row.id, {
      title: title ?? row.title,
      objective: objective ?? row.objective,
      maxTurns: maxTurns ?? row.maxTurns,
      ownerMemberId: inCharge?.memberId ?? row.ownerMemberId,
      groupId: inCharge ? inCharge.groupId : row.groupId,
    });
  });
}

/**
 * « Do not ask me again »: from now on the agent launches its goals itself.
 * Only a human of the agent's own workspace, or its owner, changes its power.
 */
export async function launchAlways(
  db: Database,
  row: GoalRow,
  userId: string,
): Promise<void> {
  const found = db
    .select({
      path: agent.filePath,
      owner: agent.ownerUserId,
      home: agent.workspaceId,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, row.ownerMemberId))
    .get();
  if (!found) return;
  const mine = found.owner
    ? found.owner === userId
    : found.home === row.workspaceId;
  if (!mine) throw new AppError("FORBIDDEN", "goals:errors.notYours");
  const file = await readAgentFile(found.path);
  await writeAgentFile(found.path, {
    ...file,
    header: { ...file.header, launchGoals: true },
  });
}

/** Reached or stopped, the human wants more: the same agents go on. */
export function reopenGoal(
  db: Database,
  row: GoalRow,
  by: string,
  note: string,
): void {
  if (row.status !== "done" && row.status !== "stopped") throw notNow();
  const locale = workspaceLocale(db, row.workspaceId);
  patchGoal(db, row.id, {
    status: "active",
    paused: null,
    error: null,
    endedAt: null,
    due: true,
    news: translate(locale, "goals:model.newsReopened", {
      who: `@${handleOfMember(db, by)}`,
      note,
    }),
  });
  sayToTeam(db, row.id, { by, text: note, to: [row.ownerMemberId] });
  moveGoalCard(db, row, "started");
}

/** A human's word in the discussion: to those it names, else the chief. */
export function tellGoal(
  db: Database,
  row: GoalRow,
  by: string,
  text: string,
): void {
  const named = namedIn(db, row.id, text);
  const to = named.length > 0 ? named : [row.ownerMemberId];
  sayToTeam(db, row.id, { by, text, to });
}
