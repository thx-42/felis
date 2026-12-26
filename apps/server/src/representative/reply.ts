import { eq } from "drizzle-orm";
import { threadPlace, writesIn } from "../chat/access.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { representativeItem } from "../db/schema.ts";
import { authorize } from "../permissions/authorize.ts";
import { openQuestion } from "./question.ts";
import type { ItemRow } from "./report.ts";
import type { FollowedPlace } from "./store.ts";

export type ReplyDeps = {
  db: Database;
  notify(workspaceId: string): void;
  /** Pushes a message the agent wrote to the people of its conversation. */
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
  /** An agent waited on the owner: this message is their answer. */
  onAnswered?:
    | ((
        threadId: string,
        answer: { messageId: string; bodyMd: string; userId: string },
      ) => void)
    | undefined;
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
  const answers = openQuestion(deps.db, place, row.threadId) === row.messageId;
  const posted = postMessage(deps.db, {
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
  if (answers) {
    deps.onAnswered?.(row.threadId, {
      messageId: posted.id,
      bodyMd: input.text,
      userId: place.userId,
    });
  }
  deps.notify(place.workspaceId);
  deps.onPosted?.(row.threadId, place.agentMemberId);
}

/** Whether the agent may write where someone waits: in a room of its own, or to an agent asking its owner. */
export function mayReply(
  db: Database,
  place: FollowedPlace,
  { threadId, messageId }: { threadId: string; messageId: string },
): boolean {
  if (openQuestion(db, place, threadId) === messageId) return true;
  const room = threadPlace(db, threadId)?.channel;
  return room !== undefined && writesIn(db, room, place.agentMemberId);
}
