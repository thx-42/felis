import { oneLine, type Session } from "@felis/shared";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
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
const listMax = 100;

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

/** What was said in a conversation, blank messages left out. */
function spoken(db: Database, threadId: string, ofHumans = false) {
  return db
    .select({ body: message.bodyMd, at: message.createdAt })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(
      and(
        eq(message.threadId, threadId),
        eq(message.hidden, false),
        sql`trim(${message.bodyMd}, char(32, 9, 10, 13)) <> ''`,
        ofHumans ? isNotNull(member.userId) : undefined,
      ),
    );
}

function allSaid(db: Database, threadId: string): string[] {
  return spoken(db, threadId)
    .orderBy(asc(message.id))
    .all()
    .map((row) => row.body);
}

type Listed = Place & { last: { body: string; at: Date } | undefined };

function withLast(db: Database, place: Place): Listed {
  const last = spoken(db, place.thread.id)
    .orderBy(desc(message.id))
    .limit(1)
    .get();
  return { ...place, last };
}

const lastAt = ({ last, thread }: Listed) => last?.at ?? thread.createdAt;

/** The room's own conversation has no title: what was first asked names it. */
function titleOf(db: Database, { thread }: Place): string {
  if (!thread.isMain || thread.titled) return thread.title;
  const first = spoken(db, thread.id, true)
    .orderBy(asc(message.id))
    .limit(1)
    .get();
  return first ? excerpt(first.body).slice(0, 60) : thread.title;
}

/** One conversation as listed; nothing when it does not match the search. */
function described(
  db: Database,
  place: Listed,
  query: string,
): Session | undefined {
  const title = titleOf(db, place);
  const { summary } = place.thread;
  const found = query
    ? [title, summary ?? "", ...allSaid(db, place.thread.id)].find((text) =>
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
    excerpt: found ? around(found, query) : excerpt(place.last?.body ?? ""),
    lastAt: lastAt(place).toISOString(),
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
  const places = candidates(db, workspaceId, filter.channelId)
    .filter(
      (place) => readsThread(db, place, reader) && withItsAgent(db, place),
    )
    .map((place) => withLast(db, place))
    // One nothing was said in is only worth listing as a room's own.
    .filter(({ last, thread }) => last !== undefined || thread.isMain)
    .sort((a, b) => lastAt(b).getTime() - lastAt(a).getTime());
  // Only the ones shown are read further: a workspace may hold thousands.
  const sessions: Session[] = [];
  for (const place of places) {
    const session = described(db, place, query);
    if (session) sessions.push(session);
    if (sessions.length === listMax) break;
  }
  return sessions;
}
