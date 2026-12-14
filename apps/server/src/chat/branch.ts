import type { Thread } from "@felis/shared";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { artifact } from "../db/artifact-schema.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  channel,
  cliSession,
  event,
  member,
  message,
  run,
  thread,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { RunService } from "../runs/service.ts";
import { moderates, threadPlace, writersIn } from "./access.ts";
import { eraseMaking } from "./erase-making.ts";
import { mentionedAgents, readMentions } from "./mentions.ts";
import { postMessage } from "./post-message.ts";
import { eraseThread } from "./temporary.ts";
import { nextTitle, titleOf } from "./thread-titles.ts";
import { threadMember, threadWriter } from "./threads.ts";

/** The message and where it sits, if the user belongs to its workspace. */
function messageFor(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const member = threadMember(db, userId, row.threadId);
  return { row, member };
}

/** Nothing of a temporary thread may be copied into one that stays. */
function assertKept(db: Database, threadId: string): void {
  if (threadPlace(db, threadId)?.thread.temporary) {
    throw new AppError("FORBIDDEN", "chat:errors.temporaryThreadFork");
  }
}

type Origin = { parentMessageId: string; forked: boolean };

/** A new thread in the channel of an existing conversation. */
export function insertThread(
  db: Database,
  sourceThreadId: string,
  input: {
    memberId: string;
    title: string;
    origin?: Origin;
    temporary?: boolean;
    titled?: boolean;
    forArtifact?: boolean;
  },
): Thread {
  const place = db
    .select({
      channelId: thread.channelId,
      workspaceId: channel.workspaceId,
      forArtifact: thread.forArtifact,
    })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(thread.id, sourceThreadId))
    .get();
  if (!place) throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  const id = newId();
  const createdAt = new Date();
  db.transaction((tx) => {
    tx.insert(thread)
      .values({
        id,
        channelId: place.channelId,
        title: input.title,
        ...(input.titled && { titled: true }),
        ...(input.origin && {
          parentThreadId: sourceThreadId,
          ...input.origin,
        }),
        // A question asked again about an artifact stays on its page.
        forArtifact:
          input.forArtifact ??
          (input.origin !== undefined && place.forArtifact),
        createdByMemberId: input.memberId,
        ...(input.temporary && { temporary: true, seenAt: createdAt }),
        createdAt,
      })
      .run();
    // What was made there is shown, and changed, from where it goes on.
    if (input.origin && place.forArtifact) {
      for (const key of ["threadId", "chatThreadId"] as const) {
        tx.update(artifact)
          .set({ [key]: id })
          .where(eq(artifact[key], sourceThreadId))
          .run();
      }
    }
    tx.insert(event)
      .values({
        workspaceId: place.workspaceId,
        type: "thread.created",
        payloadJson: { threadId: id, channelId: place.channelId },
        createdAt,
      })
      .run();
  });
  return { id, title: input.title, createdAt: createdAt.toISOString() };
}

/** `/new`: an empty thread beside the conversation being read. */
export function newThread(
  db: Database,
  userId: string,
  threadId: string,
  title: string | undefined,
): Thread {
  const member = threadWriter(db, userId, threadId);
  return insertThread(db, threadId, {
    memberId: member.id,
    title: title ?? nextTitle(db, threadId),
    ...(title !== undefined && { titled: true }),
  });
}

/**
 * One's own message, as it was or rewritten, asked again in a new thread:
 * the original conversation stays untouched.
 */
export function forkMessage(
  db: Database,
  runs: RunService,
  input: { userId: string; messageId: string; bodyMd: string | undefined },
): Thread {
  const { row, member } = messageFor(db, input.userId, input.messageId);
  threadWriter(db, input.userId, row.threadId);
  assertKept(db, row.threadId);
  if (row.authorMemberId !== member.id) {
    throw new AppError("FORBIDDEN", "chat:errors.ownMessagesOnly");
  }
  const bodyMd = input.bodyMd ?? row.bodyMd;
  const mentions = readMentions(row.mentions);
  const agents = writersIn(
    db,
    row.threadId,
    mentionedAgents(db, member.workspaceId, mentions),
  );
  const forked = insertThread(db, row.threadId, {
    memberId: member.id,
    title: titleOf(bodyMd, workspaceLocale(db, member.workspaceId)),
    origin: { parentMessageId: row.id, forked: true },
  });
  const posted = postMessage(db, {
    threadId: forked.id,
    authorMemberId: member.id,
    bodyMd,
    mentions,
  });
  runs.signals.notify(member.workspaceId);
  runs.respond(
    forked.id,
    { messageId: posted.id, bodyMd, userId: input.userId },
    agents,
  );
  return forked;
}

/** A thread beside this conversation, erased once its author leaves it. */
export function temporaryThread(
  db: Database,
  userId: string,
  threadId: string,
): Thread {
  const member = threadWriter(db, userId, threadId);
  return insertThread(db, threadId, {
    memberId: member.id,
    title: translate(
      workspaceLocale(db, member.workspaceId),
      "chat:threads.temporaryTitle",
    ),
    temporary: true,
  });
}

/** The reader of a temporary thread is still there. */
export function keepAlive(
  db: Database,
  userId: string,
  threadId: string,
): void {
  threadMember(db, userId, threadId);
  db.update(thread)
    .set({ seenAt: new Date() })
    .where(eq(thread.id, threadId))
    .run();
}

/** Throws unless the member may remove what others wrote in this thread. */
function assertModerates(db: Database, threadId: string, memberId: string) {
  const room = threadPlace(db, threadId)?.channel;
  if (!room || !moderates(db, room, memberId)) {
    throw new AppError("ROOM_FORBIDDEN", "chat:errors.deleteManagersOnly");
  }
}

/** Stops the replies still open among these runs. */
async function stopRuns(
  db: Database,
  runs: RunService,
  where: ReturnType<typeof eq>,
): Promise<void> {
  const open = db
    .select({ id: run.id })
    .from(run)
    .where(and(where, inArray(run.status, ["running", "waiting"])))
    .all();
  for (const entry of open) await runs.cancel(entry.id);
}

/**
 * Removes one message. The CLI sessions of its conversation are forgotten, so
 * that no agent goes on remembering it.
 */
export async function deleteMessage(
  db: Database,
  runs: RunService,
  userId: string,
  messageId: string,
): Promise<void> {
  const { row, member } = messageFor(db, userId, messageId);
  if (row.authorMemberId !== member.id) {
    assertModerates(db, row.threadId, member.id);
  }
  // A reply still open on this message would wait for it forever.
  if (row.runId) await stopRuns(db, runs, eq(run.id, row.runId));
  db.transaction((tx) => {
    tx.delete(message).where(eq(message.id, messageId)).run();
    tx.delete(cliSession).where(eq(cliSession.threadId, row.threadId)).run();
    tx.insert(event)
      .values({
        workspaceId: member.workspaceId,
        type: "message.deleted",
        payloadJson: { messageId, threadId: row.threadId },
        createdAt: new Date(),
      })
      .run();
  });
  runs.signals.notify(member.workspaceId);
}

/** A thread of a channel, never the channel's own conversation. */
function subThread(db: Database, userId: string, threadId: string) {
  const member = threadMember(db, userId, threadId);
  const row = db.select().from(thread).where(eq(thread.id, threadId)).get();
  if (!row || row.isMain) {
    throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  }
  return { row, member, workspaceId: member.workspaceId };
}

export function renameThread(
  db: Database,
  runs: RunService,
  input: { userId: string; threadId: string; title: string },
): void {
  const { workspaceId } = subThread(db, input.userId, input.threadId);
  threadWriter(db, input.userId, input.threadId);
  db.update(thread)
    .set({ title: input.title, titled: true })
    .where(eq(thread.id, input.threadId))
    .run();
  runs.signals.notify(workspaceId);
}

function humansIn(db: Database, threadId: string): string[] {
  return db
    .selectDistinct({ id: message.authorMemberId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .all()
    .map((row) => row.id);
}

export async function deleteThread(
  db: Database,
  runs: RunService,
  userId: string,
  threadId: string,
): Promise<void> {
  const { row, member, workspaceId } = subThread(db, userId, threadId);
  // One's own thread goes freely until someone else has written in it.
  const alone =
    row.createdByMemberId === member.id &&
    humansIn(db, threadId).every((id) => id === member.id);
  if (!alone) assertModerates(db, threadId, member.id);
  await (row.forArtifact ? eraseMaking : eraseThread)(db, runs, threadId);
  runs.signals.notify(workspaceId);
}
