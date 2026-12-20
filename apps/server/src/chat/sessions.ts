import { oneLine, type Session } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import { retired } from "../agents/retired.ts";
import { requireMember } from "../api/session.ts";
import type { Database } from "../db/database.ts";
import {
  channel,
  gatewayChat,
  gatewayConnection,
  member,
  message,
  thread,
} from "../db/schema.ts";
import { readsThread } from "./access.ts";

const excerptMax = 140;

const excerpt = (text: string) => oneLine(text).slice(0, excerptMax);

/** The line around what was searched for, or the start of the text. */
function around(text: string, query: string): string {
  const line = oneLine(text);
  const at = line.toLowerCase().indexOf(query);
  const from = Math.max(0, at - 40);
  return `${from > 0 ? "…" : ""}${line.slice(from, from + excerptMax)}`;
}

/** Every conversation of the workspace's rooms and private chats. */
function candidates(db: Database, workspaceId: string, channelId?: string) {
  return (
    db
      .select({ thread, channel })
      .from(thread)
      .innerJoin(channel, eq(channel.id, thread.channelId))
      // Code sessions, workflows, artifacts being made and passing notes are
      // not found here.
      .where(
        and(
          eq(channel.workspaceId, workspaceId),
          isNull(channel.projectId),
          isNull(thread.workflowRunId),
          eq(thread.hidden, false),
          eq(thread.forArtifact, false),
          eq(thread.temporary, false),
          ...(channelId ? [eq(channel.id, channelId)] : []),
        ),
      )
      .all()
  );
}

export function sessionOriginOf(
  db: Database,
  threadId: string,
): NonNullable<Session["origin"]> | null {
  const row = db
    .select({
      network: gatewayConnection.network,
      connectionName: gatewayConnection.name,
    })
    .from(gatewayChat)
    .innerJoin(
      gatewayConnection,
      eq(gatewayConnection.id, gatewayChat.connectionId),
    )
    .where(eq(gatewayChat.threadId, threadId))
    .get();
  return row ?? null;
}

function agentOf(db: Database, memberId: string | null): string | null {
  if (memberId === null) return null;
  return (
    db
      .select({ agentId: member.agentId })
      .from(member)
      .where(eq(member.id, memberId))
      .get()?.agentId ?? null
  );
}

type Place = ReturnType<typeof candidates>[number];

/** One conversation as listed; nothing when it does not match the search. */
function described(
  db: Database,
  place: Place,
  query: string,
): Session | undefined {
  const said = db
    .select({
      body: message.bodyMd,
      at: message.createdAt,
      userId: member.userId,
    })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(
      and(eq(message.threadId, place.thread.id), eq(message.hidden, false)),
    )
    .orderBy(asc(message.id))
    .all()
    .filter((row) => row.body.trim() !== "");
  const last = said.at(-1);
  // A conversation nothing was said in is only worth listing as a room's own.
  if (!last && !place.thread.isMain) return undefined;
  // The room's own conversation has no title of its own: what was first
  // asked in it names it.
  const first = said.find((row) => row.userId !== null);
  const title =
    place.thread.isMain && !place.thread.titled && first
      ? excerpt(first.body).slice(0, 60)
      : place.thread.title;
  const { summary } = place.thread;
  const found = query
    ? [title, summary ?? "", ...said.map((row) => row.body)].find((text) =>
        text.toLowerCase().includes(query),
      )
    : undefined;
  if (query && found === undefined) return undefined;
  const dm = place.channel.kind === "dm";
  return {
    threadId: place.thread.id,
    channelId: place.channel.id,
    kind: dm ? "dm" : "room",
    place: dm ? "" : (place.channel.name ?? ""),
    agentId: dm ? agentOf(db, place.channel.principalAgentMemberId) : null,
    title,
    isMain: place.thread.isMain,
    origin: sessionOriginOf(db, place.thread.id),
    summary,
    excerpt: found ? around(found, query) : excerpt(last?.body ?? ""),
    lastAt: (last?.at ?? place.thread.createdAt).toISOString(),
  };
}

/** A private conversation leaves with its deleted agent, and comes back with it. */
function withItsAgent(db: Database, { channel }: Place): boolean {
  const { kind, principalAgentMemberId } = channel;
  if (kind !== "dm" || principalAgentMemberId === null) return true;
  return !retired(db, principalAgentMemberId);
}

/** The conversations the user may read, latest first. */
export function listSessions(
  db: Database,
  userId: string,
  workspaceId: string,
  filter: { channelId?: string | undefined; query?: string | undefined } = {},
): Session[] {
  const reader = requireMember(db, userId, workspaceId).id;
  const query = filter.query?.trim().toLowerCase() ?? "";
  return candidates(db, workspaceId, filter.channelId)
    .filter(
      (place) => readsThread(db, place, reader) && withItsAgent(db, place),
    )
    .map((place) => described(db, place, query))
    .filter((session) => session !== undefined)
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    .slice(0, 100);
}
