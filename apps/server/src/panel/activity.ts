import { activityActionSchema, type z } from "@felis/shared";
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  or,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { memberRows } from "../api/sidebar-members.ts";
import { inChannel } from "../chat/access.ts";
import { readMentions } from "../chat/mentions.ts";
import type { Database } from "../db/database.ts";
import { channel, member, message, thread, toolCall } from "../db/schema.ts";

const parent = alias(message, "parent");

/**
 * The latest messages this seat may read and could care about. Both are asked
 * of the database, so that what others write elsewhere never fills the limit.
 */
function latestFor(
  db: Database,
  seat: typeof member.$inferSelect,
  since: Date,
) {
  const { workspaceId, id } = seat;
  const readable = db
    .select()
    .from(channel)
    .where(eq(channel.workspaceId, workspaceId))
    .all()
    .filter((room) => inChannel(db, room, id))
    .map((room) => room.id);
  return db
    .select({ channel, thread, message, replyTo: parent.authorMemberId })
    .from(channel)
    .innerJoin(thread, eq(thread.channelId, channel.id))
    .innerJoin(message, eq(message.threadId, thread.id))
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .leftJoin(
      parent,
      and(
        eq(parent.id, message.replyToId),
        eq(parent.threadId, thread.id),
        eq(parent.hidden, false),
      ),
    )
    .where(
      and(
        inArray(channel.id, readable),
        eq(thread.temporary, false),
        eq(thread.hidden, false),
        isNull(thread.workflowRunId),
        eq(thread.forArtifact, false),
        eq(message.hidden, false),
        ne(message.authorMemberId, id),
        ne(message.bodyMd, ""),
        gte(message.createdAt, since),
        or(
          isNotNull(member.agentId),
          eq(channel.kind, "dm"),
          eq(parent.authorMemberId, id),
          like(message.mentions, `%"${id}"%`),
        ),
      ),
    )
    .orderBy(desc(message.id))
    .limit(200)
    .all();
}

async function forSeat(
  db: Database,
  seat: typeof member.$inferSelect,
  since: Date,
) {
  const { workspaceId, id } = seat;
  const rows = latestFor(db, seat, since);
  if (!rows.length) return [];
  const authors = new Map(
    (await memberRows(db, workspaceId, id)).map((m) => [m.id, m]),
  );
  return rows.flatMap((row) => {
    const { message: m, thread: t, channel: c } = row;
    const author = authors.get(m.authorMemberId);
    if (!author || author.retired) return [];
    const direct =
      c.kind === "dm" ||
      row.replyTo === id ||
      readMentions(m.mentions).members.includes(id);
    return [
      {
        id: m.id,
        threadId: t.id,
        workspaceId,
        title: t.isMain && c.name ? c.name : t.title,
        author,
        excerpt: m.bodyMd.slice(0, 240),
        runId: m.runId,
        direct,
        at: m.createdAt.toISOString(),
      },
    ];
  });
}

/** Only public action categories, never arguments or tool output. */
function completedActions(db: Database, ids: string[]) {
  const actions = new Map<string, Set<z.infer<typeof activityActionSchema>>>();
  if (!ids.length) return actions;
  const rows = db
    .selectDistinct({ id: toolCall.runId, name: toolCall.toolName })
    .from(toolCall)
    .where(
      and(
        inArray(toolCall.runId, ids),
        eq(toolCall.status, "done"),
        isNull(toolCall.parentId),
      ),
    )
    .all();
  for (const { id, name } of rows) {
    const action = activityActionSchema.safeParse(name);
    if (!action.success) continue;
    const set =
      actions.get(id) ?? new Set<z.infer<typeof activityActionSchema>>();
    set.add(action.data);
    actions.set(id, set);
  }
  return actions;
}

export async function activity(db: Database, userId: string) {
  const seats = db.select().from(member).where(eq(member.userId, userId)).all();
  const since = new Date(Date.now() - 7 * 86400000);
  const rows = await Promise.all(seats.map((seat) => forSeat(db, seat, since)));
  return rows
    .flatMap((entries) => {
      const actions = completedActions(
        db,
        entries.flatMap((item) => (item.runId ? [item.runId] : [])),
      );
      return entries.map((item) => ({
        ...item,
        actions: item.runId ? Array.from(actions.get(item.runId) ?? []) : [],
      }));
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}
