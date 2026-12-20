import { eq } from "drizzle-orm";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { idleReviewState } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { AgentEntry, agentThreads } from "./idle-review-queries.ts";

/** "No" only means not now: the offer comes back, at most once a day. */
const offerEveryMs = 24 * 60 * 60_000;

/**
 * In discreet mode, offers the active mode in a thread the agent could move
 * forward alone, until a human clicks "Don't offer again" (D-294).
 * Returns the thread it wrote in, if any.
 */
export function offerActiveMode(
  db: Database,
  entry: AgentEntry,
  places: ReturnType<typeof agentThreads>,
  now: Date,
): string | undefined {
  const state = db
    .select()
    .from(idleReviewState)
    .where(eq(idleReviewState.agentMemberId, entry.memberId))
    .get();
  if (state?.offersStoppedAt) return undefined;
  if (
    state?.offeredAt &&
    now.getTime() - state.offeredAt.getTime() < offerEveryMs
  ) {
    return undefined;
  }
  const place = places.find(({ thread: t }) => t.digest?.canContinueAlone);
  const open = place?.thread.digest?.open[0];
  if (!place) return undefined;
  const locale = workspaceLocale(db, entry.workspaceId);
  postMessage(db, {
    threadId: place.thread.id,
    authorMemberId: entry.memberId,
    bodyMd: open
      ? translate(locale, "runs:model.idleReview.offerOpen", { open })
      : translate(locale, "runs:model.idleReview.offer"),
    card: { kind: "idle_review", mode: "active", applied: false, offer: true },
  });
  db.insert(idleReviewState)
    .values({
      agentMemberId: entry.memberId,
      workspaceId: entry.workspaceId,
      offeredAt: now,
    })
    .onConflictDoUpdate({
      target: idleReviewState.agentMemberId,
      set: { offeredAt: now },
    })
    .run();
  return place.thread.id;
}
