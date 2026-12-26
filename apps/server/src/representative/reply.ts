import { eq } from "drizzle-orm";
import { threadPlace, writesIn } from "../chat/access.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { representativeItem } from "../db/schema.ts";
import { authorize } from "../permissions/authorize.ts";
import type { ItemRow } from "./report.ts";
import type { FollowedPlace } from "./store.ts";

export type ReplyDeps = {
  db: Database;
  notify(workspaceId: string): void;
  /** Pushes a message the agent wrote to the people of its conversation. */
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
};

/** What the agent may do of its own in this workspace, as its owner set it. */
export function replyVerdict(place: FollowedPlace, agentMemberId: string) {
  return authorize({
    action: "owner.represent",
    actorMemberId: agentMemberId,
    targetMemberId: agentMemberId,
    represents: place.level,
  });
}

/** Sends a reply in the owner's place, signed by both, and closes the matter. */
export function sendReply(
  deps: ReplyDeps,
  place: FollowedPlace,
  row: ItemRow,
  input: { text: string; status: "sent" | "alone" },
): void {
  postMessage(deps.db, {
    threadId: row.threadId,
    authorMemberId: place.agentMemberId,
    forMemberId: place.ownerMemberId,
    bodyMd: input.text,
    replyToId: row.messageId,
  });
  deps.db
    .update(representativeItem)
    .set({ status: input.status, reply: input.text })
    .where(eq(representativeItem.id, row.id))
    .run();
  deps.notify(place.workspaceId);
  deps.onPosted?.(row.threadId, place.agentMemberId);
}

/** Whether the agent may write where someone waits. */
export function mayReply(
  db: Database,
  place: FollowedPlace,
  threadId: string,
): boolean {
  const room = threadPlace(db, threadId)?.channel;
  return room !== undefined && writesIn(db, room, place.agentMemberId);
}
