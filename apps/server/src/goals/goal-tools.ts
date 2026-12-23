import type { Card } from "@felis/shared";
import { z } from "zod";
import { talkTo } from "../agents/message-agent.ts";
import {
  mayAnswer,
  requesterOf,
  seatFileFor,
} from "../agents/personal-guard.ts";
import { handleOfMember } from "../board/board-tool-people.ts";
import { postMessage } from "../chat/post-message.ts";
import { AppError } from "../errors.ts";
import type { TextKey } from "../i18n/i18n.ts";
import { chainAbove, reachOf } from "../org/org-store.ts";
import { authorize } from "../permissions/authorize.ts";
import { postText } from "../runs/pause.ts";
import { planning } from "../runs/plan.ts";
import { goalText } from "./goal-ask.ts";
import { type InCharge, inChargeNamed, leadsGroup } from "./goal-people.ts";
import {
  criteriaOf,
  depthOf,
  type GoalRow,
  goalOfThread,
  isClosed,
  maxDepth,
  patchGoal,
  requireGoal,
  setCriteria,
  treeOf,
} from "./goal-rows.ts";
import {
  at,
  type GoalAnswer,
  type GoalWhere,
  localeOf,
  say,
} from "./goal-say.ts";
import {
  closedRoomOf,
  insertGoal,
  launchGoal,
  refuseGoal,
} from "./goal-store.ts";
import { teamTool } from "./goal-team-tools.ts";
import {
  goalInputs,
  goalTeamToolNames,
  goalToolNames,
} from "./goal-tool-input.ts";
import { seesGoal } from "./goal-view.ts";

/** Open parts a goal may have at once: more, and nobody follows it. */
const maxParts = 20;

const boardWhere = (where: GoalWhere) => ({
  db: where.db,
  workspaceId: where.workspaceId,
  agentMemberId: where.agentMemberId,
  locale: localeOf(where),
});

/** What authorize() says of setting this goal to this agent (D-232). */
async function setVerdict(where: GoalWhere, target: string, launched: boolean) {
  const { db, agentMemberId } = where;
  const { header } = await seatFileFor(db, where);
  return authorize({
    actorMemberId: agentMemberId,
    targetMemberId: target,
    action: "goal.set",
    chain: chainAbove(db, target),
    powers: header,
    planning: planning(db, where.threadId),
    goal: { launched },
  });
}

/** The goal shown where it was born, for a human to launch. */
export function goalCard(where: GoalWhere, row: GoalRow): Card {
  return {
    kind: "goal",
    goalId: row.id,
    title: row.title,
    objective: row.objective,
    criteria: criteriaOf(where.db, row.id).map((one) => one.text),
  };
}

function refusedPart(
  where: GoalWhere,
  parent: GoalRow,
  to: InCharge,
): TextKey | undefined {
  if (isClosed(parent)) return "goals:model.closed";
  if (to.memberId === where.agentMemberId) return "goals:model.partToSelf";
  if (depthOf(where.db, parent) >= maxDepth) return "goals:model.tooDeep";
  const open = treeOf(where.db, parent.rootId).filter((one) => !isClosed(one));
  return open.length > maxParts ? "goals:model.tooMany" : undefined;
}

async function setGoal(where: GoalWhere, raw: unknown): Promise<GoalAnswer> {
  const { db, workspaceId, agentMemberId, threadId } = where;
  const { locale } = boardWhere(where);
  const input = goalInputs[locale].set_goal.parse(raw);
  const inCharge = inChargeNamed(boardWhere(where), input.to);
  const parent = goalOfThread(db, threadId);
  const refused = parent && refusedPart(where, parent, inCharge);
  if (refused) return say(where, refused, {}, true);
  const verdict = await setVerdict(
    where,
    inCharge.memberId,
    parent !== undefined,
  );
  const who = at(where, inCharge.memberId);
  if (verdict === "deny")
    return say(where, "goals:model.notUnder", { who }, true);
  const requester = requesterOf(db, where.runId);
  if (!mayAnswer(db, inCharge.memberId, requester)) {
    return say(where, "goals:model.ownerOnly", { who }, true);
  }
  const row = insertGoal(db, {
    ...input,
    workspaceId,
    inCharge,
    by: agentMemberId,
    launcher: agentMemberId,
    requesterUserId: requester,
    // A part of a launched goal starts at once; only a new goal waits.
    status: parent !== undefined || verdict === "allow" ? "active" : "approval",
    maxTurns: input.max_turns,
    parent,
    threadId,
  });
  const told = { id: row.id, title: row.title, who };
  if (parent) return say(where, "goals:model.partGiven", told);
  postText(db, where);
  postMessage(db, {
    threadId,
    authorMemberId: agentMemberId,
    runId: where.runId,
    bodyMd: "",
    card: goalCard(where, row),
  });
  if (verdict === "allow") return say(where, "goals:model.launched", told);
  where.notices?.goal?.(row.id, "approval");
  return say(where, "goals:model.needsHuman", told);
}

async function proposeGoal(where: GoalWhere, raw: unknown) {
  const { db, workspaceId, agentMemberId } = where;
  const { locale } = boardWhere(where);
  const input = goalInputs[locale].propose_goal.parse(raw);
  const inCharge = inChargeNamed(boardWhere(where), input.to);
  const target = inCharge.memberId;
  const verdict = authorize({
    actorMemberId: agentMemberId,
    targetMemberId: target,
    action: "goal.propose",
    reach: reachOf(db, agentMemberId),
    planning: planning(db, where.threadId),
    goal: { leads: leadsGroup(db, target) },
  });
  const who = at(where, target);
  if (verdict !== "allow") {
    return say(where, "goals:model.outOfReach", { who }, true);
  }
  const requester = requesterOf(db, where.runId);
  if (!mayAnswer(db, target, requester)) {
    return say(where, "goals:model.ownerOnly", { who }, true);
  }
  // The two agents talk where the whole workspace may read them (D-230).
  if (closedRoomOf(db, where.threadId) !== null) {
    return say(where, "goals:model.closedRoom", {}, true);
  }
  const row = insertGoal(db, {
    ...input,
    workspaceId,
    inCharge,
    by: agentMemberId,
    requesterUserId: requester,
    status: "proposed",
    maxTurns: input.max_turns,
    threadId: where.threadId,
  });
  const answer = await talkTo(where, {
    target,
    handle: handleOfMember(db, target),
    text: input.message,
    card: goalCard(where, row),
  });
  if (!answer.failed) return answer;
  const now = requireGoal(db, workspaceId, row.id);
  // Never answered: the proposal would wait for an answer nobody can give.
  if (now.status === "proposed") refuseGoal(db, now);
  if (now.status === "proposed" || now.status === "refused") return answer;
  // Taken before the other agent's turn broke: the goal stands.
  const told = { id: now.id, title: now.title, who };
  return now.status === "approval"
    ? say(where, "goals:model.needsHuman", told)
    : say(where, "goals:model.launched", told);
}

/** The agent it was proposed to takes it, changed if needed, or refuses. */
async function answerGoal(where: GoalWhere, raw: unknown): Promise<GoalAnswer> {
  const { db, workspaceId } = where;
  const { locale } = boardWhere(where);
  const input = goalInputs[locale].answer_goal.parse(raw);
  const row = requireGoal(db, workspaceId, input.goal);
  const mine = row.ownerMemberId === where.agentMemberId;
  if (!mine || row.status !== "proposed") {
    return say(where, "goals:model.notProposed", {}, true);
  }
  const told = {
    id: row.id,
    title: row.title,
    who: at(where, row.ownerMemberId),
  };
  const verdict = await setVerdict(where, row.ownerMemberId, false);
  if (verdict === "deny")
    return say(where, "runs:model.refusedByRule", {}, true);
  // Stopped or answered while the rule was being read: it stays so.
  if (requireGoal(db, workspaceId, row.id).status !== "proposed") {
    return say(where, "goals:model.notProposed", {}, true);
  }
  if (!input.accept) {
    refuseGoal(db, row);
    return say(where, "goals:model.refused", told);
  }
  if (input.criteria) setCriteria(db, row.id, input.criteria);
  patchGoal(db, row.id, {
    status: "approval",
    launcherMemberId: where.agentMemberId,
    ...(input.objective && { objective: input.objective }),
    ...(input.max_turns && { maxTurns: input.max_turns }),
  });
  if (verdict === "allow" || row.parentId !== null) {
    launchGoal(db, requireGoal(db, workspaceId, row.id), null);
    return say(where, "goals:model.launched", told);
  }
  where.notices?.goal?.(row.id, "approval");
  return say(where, "goals:model.needsHuman", told);
}

function readGoal(where: GoalWhere, raw: unknown): GoalAnswer {
  const { db, workspaceId } = where;
  const { locale } = boardWhere(where);
  const { goal } = goalInputs[locale].read_goal.parse(raw);
  const row = requireGoal(db, workspaceId, goal);
  const known = treeOf(db, row.rootId).some(
    (one) =>
      one.ownerMemberId === where.agentMemberId ||
      one.createdByMemberId === where.agentMemberId,
  );
  if (!known && !seesGoal(db, row, where.agentMemberId)) {
    throw new AppError("NOT_FOUND", "goals:errors.notFound");
  }
  return { text: goalText(db, row), failed: false };
}

async function dispatch(where: GoalWhere, name: string, input: unknown) {
  if (name === "set_goal") return setGoal(where, input);
  if (name === "propose_goal") return proposeGoal(where, input);
  if (name === "answer_goal") return answerGoal(where, input);
  if (name === "read_goal") return readGoal(where, input);
  const row = goalOfThread(where.db, where.threadId);
  if (!row) return say(where, "goals:model.notWorking", {}, true);
  return teamTool(where, row, name, input);
}

export const isGoalTool = (name: string) =>
  goalToolNames.includes(name) || goalTeamToolNames.includes(name);

/** The goal tools (D-232): each call shows in the conversation. */
export async function goalTool(
  where: GoalWhere,
  name: string,
  input: unknown,
): Promise<GoalAnswer> {
  try {
    return await dispatch(where, name, input);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = z.prettifyError(error);
      return say(where, "goals:model.invalid", { issues }, true);
    }
    if (!(error instanceof AppError)) throw error;
    const { locale } = boardWhere(where);
    return { text: error.messageIn(locale), failed: true };
  } finally {
    const row = goalOfThread(where.db, where.threadId);
    if (row) where.goals?.changed(row);
    where.goals?.pump();
  }
}
