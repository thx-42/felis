import type { ArtifactSummary } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { readsThread, threadPlace, writesIn } from "../chat/access.ts";
import { insertThread } from "../chat/branch.ts";
import { openDm } from "../chat/dms.ts";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { member, thread } from "../db/schema.ts";
import { memberOf } from "./access.ts";

/**
 * Where an artifact's conversation opens: where it was born, else its room,
 * else the reader's chat with who made it.
 */
function placeFor(db: Database, found: ArtifactSummary, userId: string) {
  if (found.threadId !== null) return found.threadId;
  if (found.roomId !== null) {
    return db
      .select({ id: thread.id })
      .from(thread)
      .where(and(eq(thread.channelId, found.roomId), eq(thread.isMain, true)))
      .get()?.id;
  }
  const mine = found.ownerUserId === null || found.ownerUserId === userId;
  if (!mine || found.authorMemberId === null) return undefined;
  const author = db
    .select({ agentId: member.agentId })
    .from(member)
    .where(eq(member.id, found.authorMemberId))
    .get();
  if (!author?.agentId) return undefined;
  return openDm(db, userId, author.agentId).threadId;
}

/**
 * The artifact's own conversation (D-245), apart from every other, opened the
 * first time: in the same room or private chat as its birth, so the same
 * people read it. Null for whoever has no way in there.
 */
export function artifactConversation(
  db: Database,
  found: ArtifactSummary,
  userId: string,
): string | null {
  const reader = memberOf(db, userId, found.workspaceId);
  if (!reader) return null;
  const reads = (threadId: string) => {
    const place = threadPlace(db, threadId);
    return place !== undefined && readsThread(db, place, reader.id);
  };
  const own = found.chatThreadId;
  if (own !== null && threadPlace(db, own)) return reads(own) ? own : null;
  const source = placeFor(db, found, userId);
  if (source === undefined || !reads(source)) return null;
  // Who only reads the room starts nothing there (D-230).
  const room = threadPlace(db, source)?.channel;
  if (!room || !writesIn(db, room, reader.id)) return null;
  const { id } = insertThread(db, source, {
    memberId: reader.id,
    title: found.title,
    titled: true,
    forArtifact: true,
  });
  db.update(artifact)
    .set({ chatThreadId: id })
    .where(eq(artifact.id, found.id))
    .run();
  return id;
}
