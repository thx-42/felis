import type {
  CardActivity,
  CardAssignee,
  CardDetail,
  Locale,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, agentGroup, handle, member } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { reachOf } from "../org/org-store.ts";
import { authorize } from "../permissions/authorize.ts";
import { memberByHandle } from "../proactive/nodes/member-lookup.ts";
import { boardsOf } from "./board-boards.ts";
import { readBoard } from "./board-read.ts";

/** A board tool call: its workspace and the agent making it. */
export type BoardWhere = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  locale: Locale;
};

type EventActivity = Exclude<CardActivity, { kind: "comment" }>;

const bare = (name: string): string => name.trim().replace(/^@/, "");

export function memberOf(where: BoardWhere, raw: string) {
  const name = bare(raw);
  for (const kind of ["agent", "human"] as const) {
    try {
      return memberByHandle(where.db, where.workspaceId, name, kind);
    } catch (error) {
      if (!(error instanceof AppError && error.code === "NOT_FOUND"))
        throw error;
    }
  }
  throw new AppError("NOT_FOUND", "runs:model.board.noMember", {
    params: { handle: name },
  });
}

export function groupOf(where: BoardWhere, raw: string) {
  const name = raw.trim();
  const groups = where.db
    .select({
      id: agentGroup.id,
      name: agentGroup.name,
      chiefMemberId: agentGroup.chiefMemberId,
    })
    .from(agentGroup)
    .where(
      and(
        eq(agentGroup.workspaceId, where.workspaceId),
        eq(agentGroup.team, true),
      ),
    )
    .all();
  const found = groups.find(
    (row) => row.name.toLowerCase() === name.toLowerCase(),
  );
  if (found) return found;
  if (groups.length === 0) {
    throw new AppError("NOT_FOUND", "runs:model.board.noGroups");
  }
  throw new AppError("NOT_FOUND", "runs:model.board.noGroup", {
    params: { name, groups: groups.map((row) => row.name).join(", ") },
  });
}

/** Members then groups, each resolved to a seat or an org group. */
export function assigneesOf(
  where: BoardWhere,
  input: { members?: string[] | undefined; groups?: string[] | undefined },
): CardAssignee[] {
  const members = (input.members ?? []).map(
    (name): CardAssignee => ({
      kind: "member",
      memberId: memberOf(where, name).id,
    }),
  );
  const groups = (input.groups ?? []).map(
    (name): CardAssignee => ({
      kind: "group",
      groupId: groupOf(where, name).id,
    }),
  );
  return [...members, ...groups];
}

export function handleOfMember(db: Database, memberId: string): string {
  const row = db
    .select({ userId: member.userId, agentId: member.agentId })
    .from(member)
    .where(eq(member.id, memberId))
    .get();
  if (row?.agentId != null) {
    return (
      db
        .select({ handle: agent.handle })
        .from(agent)
        .where(eq(agent.id, row.agentId))
        .get()?.handle ?? "?"
    );
  }
  if (row?.userId != null) {
    return (
      db
        .select({ handle: handle.handle })
        .from(handle)
        .where(eq(handle.userId, row.userId))
        .get()?.handle ?? "?"
    );
  }
  return "?";
}

function groupName(db: Database, groupId: string): string {
  return (
    db
      .select({ name: agentGroup.name })
      .from(agentGroup)
      .where(eq(agentGroup.id, groupId))
      .get()?.name ?? "?"
  );
}

export function assigneeLabel(db: Database, assignee: CardAssignee): string {
  return assignee.kind === "member"
    ? `@${handleOfMember(db, assignee.memberId)}`
    : `group:${groupName(db, assignee.groupId)}`;
}

function assigneeText(
  db: Database,
  locale: Locale,
  assignee: CardAssignee,
): string {
  return assignee.kind === "member"
    ? `@${handleOfMember(db, assignee.memberId)}`
    : translate(locale, "runs:model.board.groupName", {
        name: groupName(db, assignee.groupId),
      });
}

function activityText(
  db: Database,
  locale: Locale,
  entry: EventActivity,
): string {
  switch (entry.kind) {
    case "moved":
      return translate(locale, "runs:model.board.activity.moved", {
        from: entry.from,
        to: entry.to,
      });
    case "assigned":
      return translate(locale, "runs:model.board.activity.assigned", {
        assignee: assigneeText(db, locale, entry.assignee),
      });
    case "unassigned":
      return translate(locale, "runs:model.board.activity.unassigned", {
        assignee: assigneeText(db, locale, entry.assignee),
      });
    case "archived":
      return translate(locale, "runs:model.board.activity.archived");
    case "restored":
      return translate(locale, "runs:model.board.activity.restored");
    default:
      return translate(locale, "runs:model.board.activity.created");
  }
}

/** A comment keeps its body; every other event is summed up in words. */
export function activityOf(db: Database, locale: Locale, entry: CardActivity) {
  const author = `@${handleOfMember(db, entry.memberId)}`;
  if (entry.kind === "comment") {
    return { at: entry.at, kind: entry.kind, author, body: entry.body };
  }
  return {
    at: entry.at,
    kind: entry.kind,
    author,
    text: activityText(db, locale, entry),
  };
}

const keyOf = (assignee: CardAssignee): string =>
  assignee.kind === "member"
    ? `member:${assignee.memberId}`
    : `group:${assignee.groupId}`;

export function addedOf(
  card: CardDetail,
  list: CardAssignee[],
): CardAssignee[] {
  const current = new Set(card.assignees.map(keyOf));
  return list.filter((assignee) => !current.has(keyOf(assignee)));
}

/** The agent to check, or undefined when the assignment is open to anyone. */
function assignmentTarget(
  where: BoardWhere,
  assignee: CardAssignee,
): string | undefined {
  if (assignee.kind === "group") {
    const chief =
      where.db
        .select({ chiefMemberId: agentGroup.chiefMemberId })
        .from(agentGroup)
        .where(eq(agentGroup.id, assignee.groupId))
        .get()?.chiefMemberId ?? null;
    return chief === null || chief === where.agentMemberId ? undefined : chief;
  }
  if (assignee.memberId === where.agentMemberId) return undefined;
  const row = where.db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, assignee.memberId))
    .get();
  return row === undefined || row.agentId === null
    ? undefined
    : assignee.memberId;
}

/** New agent assignees follow the org chart; humans and oneself are open. */
export function refuseAssignment(
  where: BoardWhere,
  added: CardAssignee[],
): string | undefined {
  const reach = reachOf(where.db, where.agentMemberId);
  for (const assignee of added) {
    const target = assignmentTarget(where, assignee);
    if (target === undefined) continue;
    const verdict = authorize({
      actorMemberId: where.agentMemberId,
      targetMemberId: target,
      action: "board.assign",
      reach,
    });
    if (verdict === "allow") continue;
    return translate(where.locale, "runs:model.board.assignOutOfReach", {
      who: assigneeText(where.db, where.locale, assignee),
    });
  }
  return undefined;
}

/** Several boards and none named: the list, so the model can pick one. */
export function boardMenuText(where: BoardWhere, archived: boolean): string {
  const boards = boardsOf(where.db, where.workspaceId).map((board) => ({
    id: board.id,
    name: board.name,
    cards: readBoard(where.db, where.workspaceId, board.id, archived).cards
      .length,
  }));
  return JSON.stringify({
    boards,
    hint: translate(where.locale, "runs:model.board.chooseBoard"),
  });
}
