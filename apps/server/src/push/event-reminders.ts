import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { member } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { findEvent } from "../proactive/planned-events.ts";
import type { PushNotice } from "./pusher.ts";

type Pusher = { notifyUser(userId: string, notice: PushNotice): Promise<void> };

export type EventReminderDeps = {
  db: Database;
  pusher: Pusher;
  /** Also sends the notice out through the member's Gateway connection. */
  onNotice?:
    | ((
        workspaceId: string,
        userId: string,
        notice: { title: string; body: string; url: string },
      ) => void)
    | undefined;
};

/** Who wrote the event, while they still belong to the workspace. */
function authorOf(db: Database, memberId: string): string | undefined {
  return (
    db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.id, memberId))
      .get()?.userId ?? undefined
  );
}

/**
 * Tells who wrote an event that it is about to start: each occurrence once, on
 * the existing push and Gateway notices. After a restart, one already started
 * is not worth a reminder.
 */
export function createEventReminders(deps: EventReminderDeps) {
  return async function remindEvent(
    eventId: string,
    startAt: Date,
  ): Promise<void> {
    const row = findEvent(deps.db, eventId);
    const userId = row && authorOf(deps.db, row.createdByMemberId);
    if (!row || !userId || startAt.getTime() < Date.now()) return;
    const locale = workspaceLocale(deps.db, row.workspaceId);
    const timezone = workspaceTimezone(deps.db, row.workspaceId);
    const when = new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(startAt);
    const title = translate(locale, "runs:push.eventReminder", {
      title: row.title,
    });
    const body = translate(locale, "runs:push.eventReminderBody", { when });
    const url = `/w/${row.workspaceId}/agenda`;
    const tag = `event-${row.id}-${startAt.getTime()}`;
    deps.onNotice?.(row.workspaceId, userId, { title, body, url });
    await deps.pusher.notifyUser(userId, { title, body, url, tag });
  };
}
