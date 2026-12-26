import type { ReportItem, RepresentReport } from "@felis/shared";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { readsThread, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { member, message, representativeItem } from "../db/schema.ts";
import { placesOfUser, representativeOf } from "./store.ts";

export type ItemRow = typeof representativeItem.$inferSelect;

const day = 24 * 60 * 60_000;
/** News grows old in a day; someone waiting is kept a week. */
const newsMs = day;
const asksMs = 7 * day;
const shownPerSpace = 8;
const historyLength = 100;

/** Someone is no longer waiting once the human wrote in the conversation. */
function answeredSince(db: Database, row: ItemRow, memberId: string): boolean {
  const last = db
    .select({ id: message.id })
    .from(message)
    .where(
      and(
        eq(message.threadId, row.threadId),
        eq(message.authorMemberId, memberId),
      ),
    )
    .orderBy(desc(message.id))
    .limit(1)
    .get();
  return last !== undefined && last.id > row.messageId;
}

/** The line as its owner sees it; nothing once they may not read its source. */
export function viewItem(
  db: Database,
  userId: string,
  row: ItemRow,
): ReportItem | undefined {
  const place = threadPlace(db, row.threadId);
  const reader = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, row.workspaceId), eq(member.userId, userId)),
    )
    .get();
  const told = db
    .select({ id: message.id })
    .from(message)
    .where(eq(message.id, row.messageId))
    .get();
  if (!told || !place || !reader || !readsThread(db, place, reader.id))
    return undefined;
  const mine = row.status === "asks" && answeredSince(db, row, reader.id);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    threadId: row.threadId,
    place: placeName(place),
    text: row.text,
    status: mine ? "mine" : row.status,
    reply: row.reply,
    at: row.createdAt.toISOString(),
  };
}

/** « #quotes », or the title of the conversation. */
export function placeName(
  place: NonNullable<ReturnType<typeof threadPlace>>,
): string {
  const { channel, thread: t } = place;
  return t.isMain && channel.kind === "room" && channel.name
    ? `#${channel.name}`
    : t.title;
}

export function readReport(db: Database, userId: string): RepresentReport {
  const found = representativeOf(db, userId);
  if (!found) return { agentId: null, homeWorkspaceId: null, spaces: [] };
  const now = Date.now();
  const rows = db
    .select()
    .from(representativeItem)
    .where(
      and(
        eq(representativeItem.userId, userId),
        or(
          gte(representativeItem.createdAt, new Date(now - newsMs)),
          and(
            eq(representativeItem.status, "asks"),
            gte(representativeItem.createdAt, new Date(now - asksMs)),
          ),
        ),
      ),
    )
    .orderBy(desc(representativeItem.id))
    .all();
  const spaces = placesOfUser(db, userId)
    .filter((place) => place.level !== "none")
    .map(({ readAt, ...place }) => {
      const items = rows
        .filter((row) => row.workspaceId === place.workspaceId)
        .flatMap((row) => viewItem(db, userId, row) ?? []);
      // Who waits comes first, whatever its age.
      const waits = items.filter((item) => item.status === "asks");
      const rest = items.filter((item) => item.status !== "asks");
      return {
        ...place,
        readAt: readAt?.toISOString() ?? null,
        items: [...waits, ...rest].slice(0, shownPerSpace),
      };
    });
  const { agentId, homeWorkspaceId } = found;
  return { agentId, homeWorkspaceId, spaces };
}

/** Every reply it sent for its owner, by itself or once read. */
export function representHistory(db: Database, userId: string): ReportItem[] {
  return db
    .select()
    .from(representativeItem)
    .where(
      and(
        eq(representativeItem.userId, userId),
        inArray(representativeItem.status, ["sent", "alone"]),
      ),
    )
    .orderBy(desc(representativeItem.id))
    .limit(historyLength)
    .all()
    .flatMap((row) => viewItem(db, userId, row) ?? []);
}
