import { activityActionSchema, type z } from "@felis/shared";
import { and, desc, eq, gte, inArray, isNull, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { memberRows } from "../api/sidebar-members.ts";
import { readsThread } from "../chat/access.ts";
import { readMentions } from "../chat/mentions.ts";
import type { Database } from "../db/database.ts";
import { channel, member, message, thread, toolCall } from "../db/schema.ts";

const parent = alias(message, "parent");

async function forSeat(
  db: Database,
  seat: typeof member.$inferSelect,
  since: Date,
) {
  const { workspaceId, id } = seat;
  const rows = db
    .select({ channel, thread, message, replyTo: parent.authorMemberId })
    .from(channel)
    .innerJoin(thread, eq(thread.channelId, channel.id))
    .innerJoin(message, eq(message.threadId, thread.id))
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
        eq(channel.workspaceId, workspaceId),
        eq(thread.temporary, false),
        eq(thread.hidden, false),
        isNull(thread.workflowRunId),
        eq(thread.forArtifact, false),
        eq(message.hidden, false),
        ne(message.authorMemberId, id),
        ne(message.bodyMd, ""),
        gte(message.createdAt, since),
      ),
    )
    .orderBy(desc(message.id))
    .limit(200)
    .all();
  if (!rows.length) return [];
  const authors = new Map(
    (await memberRows(db, workspaceId, id)).map((m) => [m.id, m]),
  );
  const allowed = new Map<string, boolean>();
  return rows.flatMap((row) => {
    const { message: m, thread: t, channel: c } = row;
    const author = authors.get(m.authorMemberId);
    if (!author || author.retired) return [];
    const visible = allowed.get(t.id) ?? readsThread(db, row, id);
    allowed.set(t.id, visible);
    if (!visible) return [];
    const direct =
      c.kind === "dm" ||
      row.replyTo === id ||
      readMentions(m.mentions).members.includes(id);
    if (!direct && author.kind !== "agent") return [];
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
