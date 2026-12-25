import { cardDescriptionSchema, cardTitleSchema } from "@felis/shared";
import { desc, eq } from "drizzle-orm";
import { ownerOfMember } from "../agents/personal-guard.ts";
import { isOwnPrivateThread } from "../agents/seat.ts";
import { boardsOf } from "../board/board-boards.ts";
import { createCard } from "../board/board-cards.ts";
import { columnsOf } from "../board/board-columns.ts";
import type { Database } from "../db/database.ts";
import { cliSession, event, member, message, run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  addMemory,
  closedRoomOf,
  type MemoryRow,
} from "../memory/memory-store.ts";
import type { RunService } from "../runs/service.ts";
import { threadPlace } from "./access.ts";
import { messageFor } from "./message-for.ts";
import { threadWriter } from "./threads.ts";

const memoryLength = 500;
const titleLength = 200;
const descriptionLength = 20_000;

function cut(text: string, length: number): string {
  return text.length <= length
    ? text
    : `${text.slice(0, length - 1).trimEnd()}…`;
}

/** What a message says, or a refusal when it only carries a card or a file. */
function wordsOf(row: { bodyMd: string }): string {
  const text = row.bodyMd.trim();
  if (text === "") {
    throw new AppError("INVALID_REQUEST", "chat:errors.messageEmpty");
  }
  return text;
}

/** A card at the end of the first column of the first board. */
export function taskFromMessage(
  db: Database,
  userId: string,
  messageId: string,
): { id: string } {
  const { row, member: me } = messageFor(db, userId, messageId);
  const text = wordsOf(row);
  if (threadPlace(db, row.threadId)?.thread.temporary) {
    throw new AppError("FORBIDDEN", "chat:errors.temporaryThreadKeep");
  }
  const [board] = boardsOf(db, me.workspaceId);
  const [column] = board ? columnsOf(db, board.id) : [];
  if (!column) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const [line = text] = text.split("\n");
  const title = cardTitleSchema.parse(cut(line.trim(), titleLength));
  const { id } = createCard(db, me.workspaceId, me.id, {
    columnId: column.id,
    title,
    ...(title !== text && {
      description: cardDescriptionSchema.parse(cut(text, descriptionLength)),
    }),
  });
  return { id };
}

/** The agent one talks to: who wrote the message, or the one of the private talk. */
function rememberer(
  db: Database,
  authorMemberId: string | null,
  threadId: string,
): string | null {
  const isAgent = (id: string | null | undefined) =>
    typeof id === "string" &&
    Boolean(
      db
        .select({ agentId: member.agentId })
        .from(member)
        .where(eq(member.id, id))
        .get()?.agentId,
    );
  if (isAgent(authorMemberId)) return authorMemberId;
  const room = threadPlace(db, threadId)?.channel;
  const agent = room?.principalAgentMemberId;
  return agent && isAgent(agent) ? agent : null;
}

/** Notes the message as a fact, where the conversation's own rules keep it. */
export function rememberMessage(
  db: Database,
  userId: string,
  messageId: string,
): MemoryRow {
  const { row, member: me } = messageFor(db, userId, messageId);
  const text = cut(wordsOf(row), memoryLength);
  if (threadPlace(db, row.threadId)?.thread.temporary) {
    throw new AppError("FORBIDDEN", "chat:errors.temporaryThreadKeep");
  }
  const found = rememberer(db, row.authorMemberId, row.threadId);
  // Nobody writes in the memory of someone else's personal agent (D-290).
  const owner = found ? ownerOfMember(db, found) : null;
  const ownerMemberId = owner === null || owner === userId ? found : null;
  const room = threadPlace(db, row.threadId)?.channel;
  // Said in private to an agent others use too: it is about this person only.
  const personal =
    ownerMemberId !== null &&
    room?.kind === "dm" &&
    !isOwnPrivateThread(db, row.threadId);
  return addMemory(
    db,
    {
      workspaceId: me.workspaceId,
      authorMemberId: me.id,
      sourceThreadId: row.threadId,
      sourceMessageId: row.id,
      ...(personal
        ? { aboutUserId: userId }
        : { roomId: closedRoomOf(db, row.threadId) }),
    },
    {
      ownerMemberId,
      type: "permanent",
      confidence: null,
      pinned: false,
      text,
      expiresAt: null,
    },
  );
}

/**
 * The last reply of a conversation, asked again: the first one goes, and the
 * agent forgets it said it. Only who asked for it may, as it runs on their rights.
 */
export function redoReply(
  db: Database,
  runs: RunService,
  userId: string,
  messageId: string,
): { runId: string } {
  const { row, member: me } = messageFor(db, userId, messageId);
  threadWriter(db, userId, row.threadId);
  const last = db
    .select({ runId: message.runId })
    .from(message)
    .where(eq(message.threadId, row.threadId))
    .orderBy(desc(message.createdAt), desc(message.id))
    .get();
  const { runId } = row;
  const reply = runId
    ? db.select().from(run).where(eq(run.id, runId)).get()
    : undefined;
  if (!runId || !reply || last?.runId !== runId) {
    throw new AppError("RUN_NOT_RETRYABLE", "chat:errors.lastReplyOnly");
  }
  if (reply.requesterUserId !== userId) {
    throw new AppError("FORBIDDEN", "chat:errors.redoRequesterOnly");
  }
  return {
    runId: runs.redo(runId, () => {
      db.transaction((tx) => {
        const gone = tx
          .delete(message)
          .where(eq(message.runId, runId))
          .returning({ id: message.id })
          .all();
        tx.delete(cliSession)
          .where(eq(cliSession.threadId, row.threadId))
          .run();
        for (const { id } of gone) {
          tx.insert(event)
            .values({
              workspaceId: me.workspaceId,
              type: "message.deleted",
              payloadJson: { messageId: id, threadId: row.threadId },
              createdAt: new Date(),
            })
            .run();
        }
      });
    }),
  };
}
