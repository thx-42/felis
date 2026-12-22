import { readFile } from "node:fs/promises";
import { and, eq, inArray, isNull, like, ne } from "drizzle-orm";
import type { Logger } from "pino";
import type { Masker } from "../activity/record.ts";
import { isOwnPrivateThread, seatOf } from "../agents/seat.ts";
import { allowedIn, threadPlace } from "../chat/access.ts";
import { uploadPath } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { card, member, message, upload } from "../db/schema.ts";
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
function arrivalTarget(db: Database, threadId: string): LibraryTarget | null {
  if (!isOwnPrivateThread(db, threadId)) return null;
  const agentMemberId = threadPlace(db, threadId)?.channel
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
type ArrivalDeps = {
  db: Database;
  dataDir: string;
  masker: Masker;
  logger?: Logger | undefined;
};

async function fileOnArrival(
  deps: ArrivalDeps,
  target: LibraryTarget,
  file: Arrival,
): Promise<void> {
  await addDocument({ db: deps.db, dataDir: deps.dataDir }, target, {
    name: file.name,
    mediaType: file.mediaType,
    bytes: file.bytes,
    source: "conversation",
    addedBy: file.senderMemberId,
    people: threadPeople(deps.db, file, deps.masker),
  });
}

/** Named in an earlier message of the thread: filed then, if at all. */
function sentBefore(
  db: Database,
  threadId: string,
  messageId: string,
  uploadId: string,
): boolean {
  return (
    db
      .select({ id: message.id })
      .from(message)
      .where(
        and(
          eq(message.threadId, threadId),
          ne(message.id, messageId),
          like(message.mentions, `%"${uploadId}"%`),
        ),
      )
      .get() !== undefined
  );
}

/**
 * Files the author's own uploads once a message sends them: a file picked
 * then dropped from a draft is never filed nor read.
 */
export async function fileSentUploads(
  deps: ArrivalDeps,
  sent: { threadId: string; messageId: string; authorMemberId: string },
  uploadIds: readonly string[],
): Promise<void> {
  if (uploadIds.length === 0) return;
  const target = arrivalTarget(deps.db, sent.threadId);
  if (target === null) return;
  const rows = deps.db
    .select()
    .from(upload)
    .where(
      and(
        inArray(upload.id, [...new Set(uploadIds)]),
        eq(upload.threadId, sent.threadId),
        eq(upload.memberId, sent.authorMemberId),
      ),
    )
    .all();
  for (const row of rows) {
    if (row.memberId === null) continue;
    if (!readableMediaType(row.mediaType, row.name)) continue;
    if (sentBefore(deps.db, sent.threadId, sent.messageId, row.id)) continue;
    try {
      const bytes = new Uint8Array(
        await readFile(uploadPath(deps.dataDir, row)),
      );
      await fileOnArrival(deps, target, {
        threadId: sent.threadId,
        senderMemberId: row.memberId,
        workspaceId: row.workspaceId,
        name: row.name,
        mediaType: row.mediaType,
        bytes,
      });
    } catch (error) {
      if (!deps.logger) throw error;
      deps.logger.error(
        { err: error, threadId: sent.threadId, name: row.name },
        "could not file a conversation upload in the library",
      );
    }
  }
}
