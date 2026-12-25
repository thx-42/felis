import {
  defaultGoalTurns,
  type HandOverGoal,
  type UpdateGoal,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { changeAgentFile } from "../agents/change-agent-file.ts";
import { mayAnswer } from "../agents/personal-guard.ts";
import { handleOfMember } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { agent, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { assertUnlocked } from "../roles/role-guard.ts";
import { placeGoalCard } from "./goal-card.ts";
import { type InCharge, inChargeOf } from "./goal-people.ts";
import {
  type GoalRow,
  isClosed,
  isLaunched,
  patchGoal,
  setCriteria,
  treeOf,
} from "./goal-rows.ts";
import { mayWake, namedIn, openGoalOnCard, sayToTeam } from "./goal-store.ts";

const notNow = () => new AppError("INVALID_REQUEST", "goals:errors.notNow");

/** Who takes over an agent's parts: it is no longer there (D-240), or a human prefers another. */
export function successor(
  db: Database,
  row: GoalRow,
  input: HandOverGoal,
  userId: string,
): InCharge {
  const left = treeOf(db, row.id).some(
    (one) => one.ownerMemberId === input.from && !isClosed(one),
  );
  if (!isLaunched(row) || !left) throw notNow();
  const to = inChargeOf(db, row.workspaceId, input.assignee);
  if (to.memberId === input.from) throw notNow();
  if (!mayAnswer(db, to.memberId, userId)) {
    throw new AppError("AGENT_OWNER_ONLY", "goals:errors.ownerOnly");
  }
  return to;
}

/**
 * A human changes a goal, launched or not. Under way it keeps who is in charge
 * (that is handed over), what is already reached, and its team is told.
 */
export function changeGoal(
  db: Database,
  row: GoalRow,
  input: UpdateGoal,
  { memberId: by, userId }: { memberId: string; userId: string },
): void {
  const going = isLaunched(row) && !isClosed(row);
  // While its result is checked, the judge reads the criteria as they were.
  if (going ? row.status === "checking" : row.status !== "approval") {
    throw notNow();
  }
  if (going && input.assignee) throw notNow();
  if (going && (input.maxTurns ?? row.maxTurns) < row.turnsUsed) {
    throw new AppError("INVALID_REQUEST", "goals:errors.turnsUsed", {
      params: { count: row.turnsUsed },
    });
  }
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
      effort: input.effort === undefined ? row.effort : input.effort,
      ownerMemberId: inCharge?.memberId ?? row.ownerMemberId,
      groupId: inCharge ? inCharge.groupId : row.groupId,
    });
    if (going) {
      const text = translate(
        workspaceLocale(db, row.workspaceId),
        "goals:model.changedByHuman",
      );
      sayToTeam(db, row.id, { by, text, to: [row.ownerMemberId] });
    }
  });
}

/**
 * The agent « Do not ask me again » is about: the one whose power decided that
 * this goal waits for a human. None for a visitor, whose power only holds at
 * home, nor for someone else's personal agent.
 */
export function trustable(db: Database, row: GoalRow, userId: string) {
  if (row.launcherMemberId === null) return undefined;
  const found = db
    .select({
      memberId: member.id,
      path: agent.filePath,
      owner: agent.ownerUserId,
      home: agent.workspaceId,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(eq(member.id, row.launcherMemberId))
    .get();
  const atHome = found?.home === row.workspaceId;
  return atHome && (found.owner === null || found.owner === userId)
    ? found
    : undefined;
}

/** From now on the agent launches the goals it sets by itself. */
export async function launchAlways(
  db: Database,
  row: GoalRow,
  userId: string,
): Promise<void> {
  if (row.status !== "approval") throw notNow();
  const found = trustable(db, row, userId);
  if (!found) throw new AppError("FORBIDDEN", "goals:errors.notTrustable");
  assertUnlocked(db, row.workspaceId, row.launcherMemberId ?? "");
  await changeAgentFile(found.path, (file) => ({
    ...file,
    header: { ...file.header, launchGoals: true },
  }));
}

/** Reached or stopped, the human wants more: the same agents go on. */
export function reopenGoal(
  db: Database,
  row: GoalRow,
  by: string,
  note: string,
): void {
  if (row.status !== "done" && row.status !== "stopped") throw notNow();
  if (row.cardId !== null && openGoalOnCard(db, row.cardId)) {
    throw new AppError("INVALID_REQUEST", "goals:errors.hasGoal");
  }
  const locale = workspaceLocale(db, row.workspaceId);
  const exhausted = row.turnsUsed >= row.maxTurns;
  patchGoal(db, row.id, {
    status: "active",
    paused: null,
    error: null,
    endedAt: null,
    due: true,
    ...(exhausted && { maxTurns: row.maxTurns + defaultGoalTurns }),
    news: translate(locale, "goals:model.newsReopened", {
      who: `@${handleOfMember(db, by)}`,
    }),
  });
  sayToTeam(db, row.id, { by, text: note, to: [row.ownerMemberId] });
  placeGoalCard(db, row);
}

/**
 * A human's word in the discussion: to those it names, and to the chief when it
 * names nobody, or someone whose part is over and who would not read it.
 */
export function tellGoal(
  db: Database,
  row: GoalRow,
  by: string,
  text: string,
): void {
  const named = namedIn(db, row.id, text);
  const parts = treeOf(db, row.id).filter(mayWake);
  const reached = (id: string) => parts.some((one) => one.ownerMemberId === id);
  const heard = named.length > 0 && named.every(reached);
  const to = heard ? named : [...named, row.ownerMemberId];
  sayToTeam(db, row.id, { by, text, to });
}
