import { handleOfMember } from "../board/board-tool-people.ts";
import { translate } from "../i18n/i18n.ts";
import { authorize } from "../permissions/authorize.ts";
import { planning } from "../runs/plan.ts";
import {
  acceptAgreement,
  agreementTitled,
  inForce,
  writeAgreement,
} from "./agreements.ts";
import {
  criteriaOf,
  type GoalRow,
  goalOf,
  isClosed,
  markCriterion,
  patchGoal,
  requireGoal,
  treeOf,
  wakeGoal,
} from "./goal-rows.ts";
import {
  at,
  type GoalAnswer,
  type GoalWhere,
  localeOf,
  say,
} from "./goal-say.ts";
import { closeGoal, namedIn, sayToTeam, teamOf } from "./goal-store.ts";
import { rootOf } from "./goal-thread.ts";
import { goalInputs } from "./goal-tool-input.ts";

/** Members of the team by handle; those who are not in it are said. */
function namedTeam(where: GoalWhere, row: GoalRow, handles: readonly string[]) {
  const found = new Map(
    teamOf(where.db, row.rootId).map((id) => [
      handleOfMember(where.db, id).toLowerCase(),
      id,
    ]),
  );
  const asked = handles.map((one) => one.replace(/^@/, "").toLowerCase());
  return {
    ids: asked.flatMap((one) => found.get(one) ?? []),
    unknown: asked.filter((one) => !found.has(one)),
    team: [...found.keys()].map((one) => `@${one}`).join(", "),
  };
}

function tellTeam(where: GoalWhere, row: GoalRow, raw: unknown): GoalAnswer {
  const input = goalInputs[localeOf(where)].tell_team.parse(raw);
  const { ids, unknown, team } = namedTeam(where, row, input.to ?? []);
  if (unknown.length > 0) {
    const who = unknown.join(", ");
    return say(where, "goals:model.notInTeam", { who, team }, true);
  }
  const named = [...ids, ...namedIn(where.db, row.rootId, input.text)];
  sayToTeam(where.db, row.rootId, {
    by: where.agentMemberId,
    text: input.text,
    to: named.length > 0 ? named : teamOf(where.db, row.rootId),
  });
  return say(where, "goals:model.told");
}

/** Wakes the open parts of these members, with a line saying why. */
function wakeMembers(
  where: GoalWhere,
  row: GoalRow,
  members: readonly string[],
  news: string,
): void {
  for (const part of treeOf(where.db, row.rootId)) {
    if (isClosed(part) || part.status === "review") continue;
    if (part.ownerMemberId === where.agentMemberId) continue;
    if (members.includes(part.ownerMemberId)) {
      wakeGoal(where.db, part.id, news);
    }
  }
}

function propose(where: GoalWhere, row: GoalRow, raw: unknown): GoalAnswer {
  const { db, agentMemberId } = where;
  const locale = localeOf(where);
  const input = goalInputs[locale].write_agreement.parse(raw);
  const { ids, unknown, team } = namedTeam(where, row, input.with);
  if (unknown.length > 0) {
    const who = unknown.join(", ");
    return say(where, "goals:model.notInTeam", { who, team }, true);
  }
  const chief = rootOf(db, row).ownerMemberId === agentMemberId;
  const known = agreementTitled(db, row.rootId, input.title);
  const before = known?.parties.map((party) => party.memberId) ?? [];
  if (known && !chief && !before.includes(agentMemberId)) {
    return say(where, "goals:model.notParty", {}, true);
  }
  // Whoever it already concerned still has a say.
  const parties = [agentMemberId, ...before, ...ids];
  const { title, body } = input;
  writeAgreement(db, row.rootId, {
    title,
    body,
    by: agentMemberId,
    parties,
    decided: chief,
  });
  const by = at(where, agentMemberId);
  const news = chief ? "goals:model.newsDecided" : "goals:model.newsProposed";
  wakeMembers(where, row, parties, translate(locale, news, { title, by }));
  return say(where, chief ? "goals:model.decided" : "goals:model.proposed", {
    title,
  });
}

function accept(where: GoalWhere, row: GoalRow, raw: unknown): GoalAnswer {
  const { db, agentMemberId } = where;
  const locale = localeOf(where);
  const { title } = goalInputs[locale].accept_agreement.parse(raw);
  const found = agreementTitled(db, row.rootId, title);
  const mine = found?.parties.some((one) => one.memberId === agentMemberId);
  if (!found || !mine) return say(where, "goals:model.notParty", {}, true);
  acceptAgreement(db, found.id, agentMemberId);
  const now = agreementTitled(db, row.rootId, title);
  if (now && inForce(now)) {
    const parties = now.parties.map((one) => one.memberId);
    const news = translate(locale, "goals:model.newsAgreed", { title });
    wakeMembers(where, row, parties, news);
  }
  return say(where, "goals:model.accepted", { title });
}

/** The one who gave a part says whether it is done (D-232). */
async function review(
  where: GoalWhere,
  row: GoalRow,
  raw: unknown,
): Promise<GoalAnswer> {
  const { db, workspaceId } = where;
  const locale = localeOf(where);
  const input = goalInputs[locale].review_part.parse(raw);
  const part = requireGoal(db, workspaceId, input.goal);
  if (part.parentId !== row.id || isClosed(part)) {
    return say(where, "goals:model.notYourPart", {}, true);
  }
  const { title } = part;
  if (input.decision === "drop") {
    if (where.goals) await where.goals.stop(part);
    else closeGoal(db, part, "stopped");
    return say(where, "goals:model.dropped", { title });
  }
  if (part.status !== "review") {
    return say(where, "goals:model.notHandedBack", { title }, true);
  }
  if (input.decision === "accept") {
    for (const one of criteriaOf(db, part.id)) {
      markCriterion(db, one.id, true, null);
    }
    closeGoal(db, part, "done");
    return say(where, "goals:model.partDone", { title });
  }
  wakeGoal(
    db,
    part.id,
    translate(locale, "goals:model.newsRedo", { notes: input.notes ?? "" }),
    { status: "active" },
  );
  return say(where, "goals:model.sentBack", { title });
}

/** Hands the work back: to whoever gave it, or to be checked. */
function finish(where: GoalWhere, row: GoalRow, raw: unknown): GoalAnswer {
  const { db } = where;
  const locale = localeOf(where);
  const { report } = goalInputs[locale].finish_goal.parse(raw);
  const open = treeOf(db, row.rootId).filter(
    (one) => one.parentId === row.id && !isClosed(one),
  );
  if (open.length > 0) {
    const parts = open.map((one) => `${one.title} (${one.id})`).join(", ");
    return say(where, "goals:model.partsOpen", { parts }, true);
  }
  const status = row.parentId === null ? "checking" : "review";
  patchGoal(db, row.id, { status, report, due: false });
  const parent = row.parentId === null ? undefined : goalOf(db, row.parentId);
  if (!parent) return handedBack(where, row);
  const news = translate(locale, "goals:model.newsHandedBack", {
    who: at(where, row.ownerMemberId),
    title: row.title,
    id: row.id,
    report,
  });
  wakeGoal(db, parent.id, news);
  return handedBack(where, row);
}

/** What an agent is told once it handed its work back. */
function handedBack(where: GoalWhere, row: GoalRow): GoalAnswer {
  const parent = row.parentId && goalOf(where.db, row.parentId);
  if (!parent) return say(where, "goals:model.toCheck");
  const who = at(where, parent.ownerMemberId);
  return say(where, "goals:model.handedBack", { who });
}

function wait(where: GoalWhere, row: GoalRow): GoalAnswer {
  // Already handed back: waiting would take the work up again.
  if (row.status === "checking" || row.status === "review") {
    return handedBack(where, row);
  }
  if (teamOf(where.db, row.rootId).length < 2) {
    return say(where, "goals:model.alone", {}, true);
  }
  // Something arrived during this turn: it is not time to wait.
  if (row.due) return say(where, "goals:model.somethingNew");
  patchGoal(where.db, row.id, { status: "waiting" });
  return say(where, "goals:model.waiting");
}

const handlers: Record<
  string,
  (
    where: GoalWhere,
    row: GoalRow,
    raw: unknown,
  ) => GoalAnswer | Promise<GoalAnswer>
> = {
  tell_team: tellTeam,
  write_agreement: propose,
  accept_agreement: accept,
  review_part: review,
  finish_goal: finish,
  wait_for_team: wait,
};

/** What an agent does within the goal it works on. */
export async function teamTool(
  where: GoalWhere,
  row: GoalRow,
  name: string,
  input: unknown,
): Promise<GoalAnswer> {
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: row.ownerMemberId,
    action: "goal.work",
    planning: planning(where.db, where.threadId),
  });
  const handler = handlers[name];
  if (verdict !== "allow" || !handler) {
    return say(where, "runs:model.refusedByRule", {}, true);
  }
  if (isClosed(row)) return say(where, "goals:model.closed", {}, true);
  return handler(where, row, input);
}
