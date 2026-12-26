import { and, desc, eq, gt, isNotNull, ne } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import type { Database } from "../db/database.ts";
import { message, run } from "../db/schema.ts";
import { runCalls } from "../runs/tool-calls.ts";
import type { FollowedPlace } from "./store.ts";

type Of = Pick<FollowedPlace, "userId" | "ownerMemberId" | "agentMemberId">;

/**
 * The message by which another agent, at work for the owner, asks them
 * something and waits; nothing while it waits for a decision or a hand-over.
 */
export function openQuestion(
  db: Database,
  place: Of,
  threadId: string,
): string | undefined {
  const waiting = db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.threadId, threadId),
        eq(run.status, "waiting"),
        eq(run.requesterUserId, place.userId),
        ne(run.agentMemberId, place.agentMemberId),
      ),
    )
    .orderBy(desc(run.id))
    .get();
  if (!waiting) return undefined;
  const last = db
    .select({ id: message.id, runId: message.runId, card: message.card })
    .from(message)
    .where(eq(message.threadId, threadId))
    .orderBy(desc(message.id))
    .get();
  if (last?.runId !== waiting.id) return undefined;
  if (readCard(last.card)?.kind !== "choices") return undefined;
  const deciding = runCalls(db, waiting.id).some(
    (call) => call.status === "pending",
  );
  return deciding ? undefined : last.id;
}

const answersInARow = 3;

/** It already spoke enough there: its owner takes over, or the two would go on. */
export function spokeEnough(
  db: Database,
  place: Of,
  threadId: string,
): boolean {
  const own = db
    .select({ id: message.id })
    .from(message)
    .where(
      and(
        eq(message.threadId, threadId),
        eq(message.authorMemberId, place.ownerMemberId),
      ),
    )
    .orderBy(desc(message.id))
    .get();
  const since = db
    .select({ id: message.id })
    .from(message)
    .where(
      and(
        eq(message.threadId, threadId),
        eq(message.authorMemberId, place.agentMemberId),
        isNotNull(message.forMemberId),
        gt(message.id, own?.id ?? ""),
      ),
    )
    .all();
  return since.length >= answersInARow;
}
