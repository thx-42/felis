import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import type { Masker } from "../activity/record.ts";
import { isOwnPrivateThread, seatOf } from "../agents/seat.ts";
import { allowedIn, threadPlace } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { card, member } from "../db/schema.ts";
import { addDocument } from "../library/document-store.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { ensureMemberCards } from "../people/card-store.ts";
import { readableMediaType } from "./extract.ts";

type Arrival = {
  threadId: string;
  senderMemberId: string;
  workspaceId: string;
  name: string;
  mediaType: string;
  bytes: Uint8Array;
};

/**
 * Where a file sent in a conversation is filed, if anywhere: only a member's
 * own conversation with their personal agent files it, in that agent's
 * library. The workspace library is read by every member, so a file sent
 * anywhere else stays in its thread until someone adds it there by hand.
 */
function arrivalTarget(db: Database, file: Arrival): LibraryTarget | null {
  if (!isOwnPrivateThread(db, file.threadId)) return null;
  const agentMemberId = threadPlace(db, file.threadId)?.channel
    .principalAgentMemberId;
  const seat = agentMemberId ? seatOf(db, agentMemberId) : undefined;
  return seat?.ownerUserId ? { kind: "agent", id: seat.agentId } : null;
}

/** The cards of the humans in the conversation: the document is about them. */
function threadPeople(db: Database, file: Arrival, masker: Masker): string[] {
  ensureMemberCards({
    db,
    workspaceId: file.workspaceId,
    memberId: file.senderMemberId,
    masker,
  });
  const humans = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, file.workspaceId), isNull(member.agentId)),
    )
    .all()
    .map((row) => row.id);
  const present = allowedIn(db, file.threadId, humans);
  if (present.length === 0) return [];
  return db
    .select({ id: card.id })
    .from(card)
    .where(
      and(
        eq(card.workspaceId, file.workspaceId),
        eq(card.kind, "member"),
        inArray(card.memberId, present),
      ),
    )
    .all()
    .map((row) => row.id);
}

/**
 * Files a document sent in a conversation into the right library, where the
 * reading queue reads and classifies it (D-300). A failure never loses the
 * upload itself: it is logged (thrown only where nothing logs).
 */
export async function fileOnArrival(
  deps: { db: Database; dataDir: string; masker: Masker; logger?: Logger },
  file: Arrival,
): Promise<void> {
  if (!readableMediaType(file.mediaType, file.name)) return;
  try {
    const target = arrivalTarget(deps.db, file);
    if (target === null) return;
    await addDocument({ db: deps.db, dataDir: deps.dataDir }, target, {
      name: file.name,
      mediaType: file.mediaType,
      bytes: file.bytes,
      source: "conversation",
      addedBy: file.senderMemberId,
      people: threadPeople(deps.db, file, deps.masker),
    });
  } catch (error) {
    if (!deps.logger) throw error;
    deps.logger.error(
      { err: error, threadId: file.threadId, name: file.name },
      "could not file a conversation upload in the library",
    );
  }
}
