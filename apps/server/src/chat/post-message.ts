import type { Card, Delivery, Mentions, Message } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { channel, event, message, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { noMentions } from "./mentions.ts";

export type PostMessageInput = {
  threadId: string;
  authorMemberId: string;
  bodyMd: string;
  runId?: string;
  card?: Card;
  hidden?: boolean;
  mentions?: Mentions;
  replyToId?: string | undefined;
  /** The human the author writes for, in their place (D-427). */
  forMemberId?: string | undefined;
  /** Sent while this run worked: it waits, or steers it (`delivery`). */
  during?: { runId: string; delivery: Delivery } | undefined;
};

/**
 * Stores a message and its event atomically. The workspace is looked up from
 * the thread so every caller records the event in the right place.
 */
export function postMessage(db: Database, input: PostMessageInput): Message {
  return db.transaction((tx) => {
    const row = tx
      .select({ workspaceId: channel.workspaceId })
      .from(thread)
      .innerJoin(channel, eq(channel.id, thread.channelId))
      .where(eq(thread.id, input.threadId))
      .get();
    if (!row) {
      throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
    }

    const id = newId();
    const createdAt = new Date();
    const runId = input.runId ?? null;
    const card = input.card ?? null;
    const mentions = input.mentions ?? noMentions;
    tx.insert(message)
      .values({
        id,
        threadId: input.threadId,
        authorMemberId: input.authorMemberId,
        bodyMd: input.bodyMd,
        runId,
        card,
        mentions,
        hidden: input.hidden ?? false,
        replyToId: input.replyToId ?? null,
        forMemberId: input.forMemberId ?? null,
        duringRunId: input.during?.runId ?? null,
        delivery: input.during?.delivery ?? null,
        createdAt,
      })
      .run();
    tx.insert(event)
      .values({
        workspaceId: row.workspaceId,
        type: "message.created",
        payloadJson: { messageId: id, threadId: input.threadId },
        createdAt,
      })
      .run();

    return {
      id,
      authorMemberId: input.authorMemberId,
      bodyMd: input.bodyMd,
      runId,
      card,
      mentions,
      ...(input.hidden && { hidden: true }),
      ...(input.replyToId && { replyToId: input.replyToId }),
      ...(input.forMemberId && { forMemberId: input.forMemberId }),
      ...(input.during && { pending: input.during.delivery }),
      createdAt: createdAt.toISOString(),
    };
  });
}
