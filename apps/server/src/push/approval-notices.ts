import { and, eq, inArray } from "drizzle-orm";
import { approversOf, askerOf, seatOf } from "../approvals/votes.ts";
import { handleOfMember } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { approvalVote, member, toolCall } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { jobOf } from "../runs/job.ts";
import type { PushNotice } from "./pusher.ts";

type Deps = {
  db: Database;
  pusher: { notifyUser(userId: string, notice: PushNotice): Promise<void> };
  onNotice?:
    | ((
        workspaceId: string,
        userId: string,
        notice: { title: string; body: string; url: string },
      ) => void)
    | undefined;
};

type Ask = { id: string; summary: string; workspaceId: string };

function usersOf(db: Database, memberIds: readonly string[]): string[] {
  if (memberIds.length === 0) return [];
  return db
    .select({ userId: member.userId })
    .from(member)
    .where(inArray(member.id, memberIds))
    .all()
    .flatMap((one) => (one.userId ? [one.userId] : []));
}

function askOf(db: Database, toolCallId: string): Ask | undefined {
  const row = db
    .select({
      id: toolCall.id,
      summary: toolCall.summary,
      runId: toolCall.runId,
    })
    .from(toolCall)
    .where(eq(toolCall.id, toolCallId))
    .get();
  if (!row) return undefined;
  return { ...row, workspaceId: jobOf(db, row.runId).workspaceId };
}

/** Deciders of an ask who have not answered it yet. */
function undecided(db: Database, ask: Ask): string[] {
  const voted = db
    .select({ memberId: approvalVote.memberId })
    .from(approvalVote)
    .where(eq(approvalVote.toolCallId, ask.id))
    .all()
    .map((one) => one.memberId);
  return approversOf(db, ask.workspaceId, askerOf(db, ask.id)).filter(
    (id) => !voted.includes(id),
  );
}

/**
 * Tells those who decide a role's asks (D-298): each pending ask reaches them
 * by push and their Gateway connection, and waits on Today; once it is
 * decided, the others hear by whom, so nobody answers in vain.
 */
export function approvalSender(deps: Deps) {
  const { db } = deps;
  function send(
    ask: Ask,
    memberIds: readonly string[],
    key: "roleAsks" | "approvalAllowed" | "approvalRefused",
    name: string,
  ) {
    const locale = workspaceLocale(db, ask.workspaceId);
    const title = translate(locale, `runs:push.${key}`, { name });
    const url = `/w/${ask.workspaceId}`;
    for (const userId of usersOf(db, memberIds)) {
      deps.onNotice?.(ask.workspaceId, userId, {
        title,
        body: ask.summary,
        url,
      });
      const notice = {
        title,
        body: ask.summary,
        url,
        tag: `approval-${ask.id}`,
      };
      void deps.pusher.notifyUser(userId, notice);
    }
  }
  return {
    /** Tells the deciders of a waiting run's role asks; false when none. */
    roleAsks(runId: string): boolean {
      const asks = db
        .select({ id: toolCall.id })
        .from(toolCall)
        .where(
          and(
            eq(toolCall.runId, runId),
            eq(toolCall.status, "pending"),
            eq(toolCall.askFrom, "role"),
          ),
        )
        .all();
      for (const { id } of asks) {
        const ask = askOf(db, id);
        const asker = askerOf(db, id);
        if (!ask) continue;
        const name = asker ? handleOfMember(db, asker) : "";
        send(ask, undecided(db, ask), "roleAsks", name);
      }
      return asks.length > 0;
    },
    approvalClosed(toolCallId: string, byUserId: string, allow: boolean): void {
      const ask = askOf(db, toolCallId);
      if (!ask) return;
      const by = seatOf(db, ask.workspaceId, byUserId);
      const name = by ? handleOfMember(db, by) : "";
      const key = allow ? "approvalAllowed" : "approvalRefused";
      send(ask, undecided(db, ask), key, name);
    },
  };
}
