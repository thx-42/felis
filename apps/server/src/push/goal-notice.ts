import { handleOfMember } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { goalOf, goalOfThread } from "../goals/goal-rows.ts";
import type { GoalNotice } from "../goals/goal-turns.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { PushNotice } from "./pusher.ts";

/** What the human a goal is for reads on their phone; none when nobody is. */
function goalNotice(
  db: Database,
  goalId: string,
  what: GoalNotice | "asks",
  by?: string,
): { userId: string; notice: PushNotice } | undefined {
  const row = goalOf(db, goalId);
  if (!row?.requesterUserId) return undefined;
  const locale = workspaceLocale(db, row.workspaceId);
  return {
    userId: row.requesterUserId,
    notice: {
      title: translate(locale, `goals:push.${what}`, {
        handle: handleOfMember(db, by ?? row.ownerMemberId),
      }),
      body: row.title,
      url: `/w/${row.workspaceId}/goals/${row.id}`,
      tag: `goal-${row.id}`,
    },
  };
}

/** Tells the one a goal is for that it needs them, or is reached (D-232). */
export function goalSender(
  db: Database,
  pusher: { notifyUser(userId: string, notice: PushNotice): Promise<void> },
) {
  function goal(goalId: string, what: GoalNotice | "asks", by?: string): void {
    const found = goalNotice(db, goalId, what, by);
    if (found) void pusher.notifyUser(found.userId, found.notice);
  }
  return {
    goal,
    /** A turn of a goal asks a human; false when the run is not one. */
    goalAsks(job: { threadId: string; agentMemberId: string }): boolean {
      const row = goalOfThread(db, job.threadId);
      if (row) goal(row.rootId, "asks", job.agentMemberId);
      return row !== undefined;
    },
  };
}
