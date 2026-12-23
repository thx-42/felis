import {
  type ActivityItem,
  type ActivityKind,
  type ActivityQuery,
  activityKindSchema,
} from "@felis/shared";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "../db/database.ts";
import {
  activityEntry,
  agent,
  channel,
  member,
  run,
  thread,
  toolCall,
} from "../db/schema.ts";
import { type Masker, maskDeep } from "./record.ts";
import { type Cursor, readCursor, writeCursor } from "./view-cursor.ts";

export const pageSize = 50;

/** Who reads the log: an admin sees everything, a member what concerns them. */
export type Reader = {
  workspaceId: string;
  memberId: string;
  userId: string;
  admin: boolean;
};

const toolKinds: ActivityKind[] = ["tool", "command", "denied"];
const commandTools = ["bash", "python"];
const periodMs = {
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
};

function sinceOf(query: ActivityQuery, now: Date): Date | undefined {
  const period = query.period ?? "all";
  return period === "all"
    ? undefined
    : new Date(now.getTime() - periodMs[period]);
}

/** The agents a human owns, as members of this workspace. */
function ownAgentMembers(db: Database, reader: Reader): string[] {
  return db
    .select({ id: member.id })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.workspaceId, reader.workspaceId),
        eq(agent.ownerUserId, reader.userId),
      ),
    )
    .all()
    .map((row) => row.id);
}

const requester = alias(member, "requester");
const decider = alias(member, "decider");
const dmHuman = alias(member, "dm_human");

/**
 * A human's private conversation stays theirs, here as in the chat (D-121):
 * not even an admin reads another member's DM through the log. Needs the
 * query to join `channel` and `dmHuman` (left join on `channel.dmMemberId`).
 */
function notOthersPrivate(reader: Reader) {
  return or(
    ne(channel.kind, "dm"),
    isNull(dmHuman.userId),
    eq(dmHuman.id, reader.memberId),
  );
}

/** Tool calls made in another member's private conversation. */
function othersPrivateCalls(db: Database, reader: Reader) {
  return db
    .select({ id: toolCall.id })
    .from(toolCall)
    .innerJoin(thread, eq(thread.id, toolCall.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(dmHuman, eq(dmHuman.id, channel.dmMemberId))
    .where(
      and(
        eq(channel.workspaceId, reader.workspaceId),
        eq(channel.kind, "dm"),
        isNotNull(dmHuman.userId),
        ne(dmHuman.id, reader.memberId),
      ),
    );
}

function toolKindSql(): SQL<ActivityKind> {
  return sql<ActivityKind>`case when ${toolCall.status} = 'denied' or ${toolCall.verdict} = 'deny' then 'denied' when ${inArray(toolCall.toolName, commandTools)} then 'command' else 'tool' end`;
}

function toolConditions(
  reader: Reader,
  query: ActivityQuery,
  cursor: Cursor | undefined,
  since: Date | undefined,
  own: string[],
) {
  const kind = toolKindSql();
  return and(
    eq(channel.workspaceId, reader.workspaceId),
    notOthersPrivate(reader),
    // A call that changed something in felis shows as that change.
    sql`not exists (select 1 from ${activityEntry} where ${activityEntry.toolCallId} = ${toolCall.id})`,
    query.kind ? sql`${kind} = ${query.kind}` : undefined,
    query.agent ? eq(run.agentMemberId, query.agent) : undefined,
    query.person ? eq(requester.id, query.person) : undefined,
    since ? gte(toolCall.startedAt, since) : undefined,
    cursor
      ? sql`(${toolCall.startedAt} < ${cursor.at} or (${toolCall.startedAt} = ${cursor.at} and 'tool:' || ${toolCall.id} < ${cursor.id}))`
      : undefined,
    reader.admin
      ? undefined
      : or(
          eq(run.requesterMemberId, reader.memberId),
          own.length ? inArray(run.agentMemberId, own) : sql`0`,
        ),
  );
}

function toolItems(
  db: Database,
  registry: Masker,
  reader: Reader,
  query: ActivityQuery,
  cursor: Cursor | undefined,
  since: Date | undefined,
  own: string[],
): ActivityItem[] {
  if (query.kind && !toolKinds.includes(query.kind)) return [];
  const rows = db
    .select({
      id: toolCall.id,
      at: toolCall.startedAt,
      kind: toolKindSql(),
      toolName: toolCall.toolName,
      summary: toolCall.summary,
      input: toolCall.inputJson,
      result: toolCall.resultText,
      agentMemberId: run.agentMemberId,
      forMemberId: requester.id,
      decidedBy: decider.id,
    })
    .from(toolCall)
    .innerJoin(run, eq(run.id, toolCall.runId))
    .innerJoin(thread, eq(thread.id, toolCall.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .leftJoin(dmHuman, eq(dmHuman.id, channel.dmMemberId))
    .leftJoin(
      requester,
      and(
        eq(requester.id, run.requesterMemberId),
        eq(requester.workspaceId, reader.workspaceId),
      ),
    )
    .leftJoin(
      decider,
      and(
        eq(decider.userId, toolCall.decidedBy),
        eq(decider.workspaceId, reader.workspaceId),
      ),
    )
    .where(toolConditions(reader, query, cursor, since, own))
    .orderBy(desc(toolCall.startedAt), desc(toolCall.id))
    .limit(pageSize + 1)
    .all();
  return rows.map((row) => {
    const summary = registry.mask(row.summary);
    return {
      id: `tool:${row.id}`,
      at: row.at.toISOString(),
      kind: row.kind,
      agentMemberId: row.agentMemberId,
      forMemberId: row.forMemberId,
      summaryKey: row.kind,
      summaryParams:
        row.kind === "command"
          ? { command: summary }
          : { tool: row.toolName, summary },
      allowedBy: row.decidedBy
        ? { type: "approval", memberId: row.decidedBy }
        : row.kind === "denied"
          ? null
          : { type: "rule" },
      before: maskDeep(registry, row.input),
      after:
        // Masked first: a secret cut in two would no longer be recognized.
        row.result === null ? null : registry.mask(row.result).slice(0, 4000),
    };
  });
}

function entryItems(
  db: Database,
  reader: Reader,
  query: ActivityQuery,
  cursor: Cursor | undefined,
  since: Date | undefined,
  own: string[],
): ActivityItem[] {
  if (query.kind && toolKinds.includes(query.kind)) return [];
  const e = activityEntry;
  const rows = db
    .select()
    .from(e)
    .where(
      and(
        eq(e.workspaceId, reader.workspaceId),
        or(
          isNull(e.toolCallId),
          notInArray(e.toolCallId, othersPrivateCalls(db, reader)),
        ),
        query.kind ? eq(e.kind, query.kind) : undefined,
        query.agent ? eq(e.agentMemberId, query.agent) : undefined,
        query.person ? eq(e.forMemberId, query.person) : undefined,
        since ? gte(e.at, since) : undefined,
        cursor
          ? sql`(${e.at} < ${cursor.at} or (${e.at} = ${cursor.at} and 'change:' || ${e.id} < ${cursor.id}))`
          : undefined,
        reader.admin
          ? undefined
          : or(
              eq(e.forMemberId, reader.memberId),
              own.length ? inArray(e.agentMemberId, own) : sql`0`,
            ),
      ),
    )
    .orderBy(desc(e.at), desc(e.id))
    .limit(pageSize + 1)
    .all();
  return rows.map((row) => ({
    id: `change:${row.id}`,
    at: row.at.toISOString(),
    kind: activityKindSchema.parse(row.kind),
    agentMemberId: row.agentMemberId,
    forMemberId: row.forMemberId,
    summaryKey: row.summaryKey,
    summaryParams: row.summaryParams,
    allowedBy: row.allowedBy ?? null,
    before: row.before ?? null,
    after: row.after ?? null,
  }));
}

/** One page of the log, newest first: tool calls and changes merged by date. */
export function activityPage(
  db: Database,
  registry: Masker,
  reader: Reader,
  query: ActivityQuery,
  now = new Date(),
): { items: ActivityItem[]; next: string | null } {
  const cursor = query.cursor ? readCursor(query.cursor) : undefined;
  const since = sinceOf(query, now);
  const own = reader.admin ? [] : ownAgentMembers(db, reader);
  const merged = [
    ...toolItems(db, registry, reader, query, cursor, since, own),
    ...entryItems(db, reader, query, cursor, since, own),
  ].sort((a, b) => b.at.localeCompare(a.at) || (a.id < b.id ? 1 : -1));
  const items = merged.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items,
    next: merged.length > pageSize && last ? writeCursor(last) : null,
  };
}
