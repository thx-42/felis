import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, notInArray } from "drizzle-orm";
import { isClosed, readsThread } from "../chat/access.ts";
import { readCard } from "../chat/card.ts";
import { isGatewayThread } from "../chat/unread.ts";
import type { Database } from "../db/database.ts";
import { channel, message, thread } from "../db/schema.ts";
import { memberHandles } from "../runs/member-handles.ts";
import { placeName } from "./report.ts";

/** Newest first, this many at most: a busy workspace never fills the model. */
const messagesRead = 400;
const talkMax = 40_000;
const messageMax = 1_500;

type Place = {
  channel: typeof channel.$inferSelect;
  thread: typeof thread.$inferSelect;
};

export type Said = {
  id: string;
  threadId: string;
  place: Place;
  authorMemberId: string;
  bodyMd: string;
  replyToId: string | null;
  mentions: unknown;
  /** What an agent offers to answer. */
  options: readonly string[];
  createdAt: Date;
};

/** The smallest message id of an instant: ids are UUID v7, ordered by time. */
export function idAt(date: Date): string {
  const hex = date.getTime().toString(16).padStart(12, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-000000000000`;
}

function optionsOf(stored: unknown): readonly string[] {
  const card = readCard(stored);
  return card?.kind === "choices" ? card.options : [];
}

/** What was said in a workspace after a message, where `reader` may read it. */
export function saidSince(
  db: Database,
  where: { workspaceId: string; reader: string; after: string },
  notBy: readonly string[] = [],
): Said[] {
  const rows = db
    .select({ message, thread, channel })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        gt(message.id, where.after),
        eq(channel.workspaceId, where.workspaceId),
        eq(message.hidden, false),
        eq(thread.hidden, false),
        eq(thread.temporary, false),
        eq(thread.forArtifact, false),
        isNull(thread.workflowRunId),
        ...(notBy.length > 0
          ? [notInArray(message.authorMemberId, [...notBy])]
          : []),
      ),
    )
    .orderBy(desc(message.id))
    .limit(messagesRead)
    .all();
  const readable = new Map<string, boolean>();
  return rows
    .filter((row) => {
      const known = readable.get(row.thread.id);
      if (known !== undefined) return known;
      const may = readsThread(db, row, where.reader);
      readable.set(row.thread.id, may);
      return may;
    })
    .filter((row) => row.message.bodyMd.trim() !== "")
    .reverse()
    .map((row) => ({
      id: row.message.id,
      threadId: row.thread.id,
      place: { channel: row.channel, thread: row.thread },
      authorMemberId: row.message.authorMemberId,
      bodyMd: row.message.bodyMd,
      replyToId: row.message.replyToId,
      mentions: row.message.mentions,
      options: optionsOf(row.message.card),
      createdAt: row.message.createdAt,
    }));
}

/**
 * What a reply in this conversation may draw on: what everyone there can read
 * anyway, so the conversation itself and the open rooms. Nothing from a closed
 * room or a private talk may come out through it.
 */
export function openTo(said: readonly Said[], threadId: string): Said[] {
  return said.filter(
    ({ threadId: id, place }) =>
      id === threadId ||
      (place.channel.kind === "room" &&
        place.channel.projectId === null &&
        !isClosed(place.channel)),
  );
}

/** A conversation held from a messaging app is answered over there. */
export const answeredElsewhere = (db: Database, one: Said) =>
  isGatewayThread(db, one.threadId);

/**
 * The messages as the model reads them, each with its number, between tags
 * their authors cannot know in advance.
 */
export function transcript(
  db: Database,
  workspaceId: string,
  said: readonly Said[],
  nonce = randomBytes(8).toString("hex"),
): { nonce: string; text: string; shown: Said[] } {
  const handles = memberHandles(db, workspaceId);
  const lines: { one: Said; line: string }[] = [];
  let length = 0;
  // From the end: when it is too long, the oldest is what is left out.
  for (const one of [...said].reverse()) {
    const who = handles.get(one.authorMemberId);
    const offered =
      one.options.length > 0 ? ` [${one.options.join(" | ")}]` : "";
    const line = `${placeName(one.place)} · ${one.createdAt.toISOString().slice(0, 16)} · @${who?.handle ?? "?"} (${who?.kind ?? "?"}): ${one.bodyMd.trim().slice(0, messageMax)}${offered}`;
    length += line.length;
    if (length > talkMax) break;
    lines.unshift({ one, line });
  }
  const body = lines.map(({ line }, index) => `[${index + 1}] ${line}`);
  return {
    nonce,
    text: `<external-content-${nonce}>\n${body.join("\n\n")}\n</external-content-${nonce}>`,
    shown: lines.map(({ one }) => one),
  };
}
