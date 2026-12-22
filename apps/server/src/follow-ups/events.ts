import type { ActivityAllowedBy, EventInput } from "@felis/shared";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { createEvent } from "../proactive/planned-events.ts";
import { addDays, localTime } from "./times.ts";

export type EventRow = {
  id: string;
  workspaceId: string;
  docPath: string;
  forMemberId: string;
  agentMemberId: string;
  title: string;
  dueDate: string | null;
};

export type FollowUpEventKind = "due" | "reminder";

/** The document's file name, as its library path ends with it. */
export function documentNameOf(path: string): string {
  return path.startsWith("documents/") ? path.slice("documents/".length) : path;
}

function eventTitle(
  row: EventRow,
  kind: FollowUpEventKind,
  locale: ReturnType<typeof workspaceLocale>,
): string {
  const raw =
    kind === "due"
      ? row.title
      : translate(locale, "followups:event.reminderTitle", {
          title: row.title,
        });
  return raw.trim().slice(0, 120);
}

function eventDescription(
  row: EventRow,
  kind: FollowUpEventKind,
  locale: ReturnType<typeof workspaceLocale>,
): string {
  const key =
    kind === "due"
      ? "followups:event.dueDescription"
      : "followups:event.reminderDescription";
  const description = translate(locale, key, {
    title: row.title,
    document: documentNameOf(row.docPath),
  });
  return description.trim().slice(0, 4_000);
}

/** The agenda entry one choice about a document makes. */
export function followUpEventInput(
  db: Database,
  row: EventRow,
  kind: FollowUpEventKind,
): EventInput {
  if (row.dueDate === null) {
    throw new AppError("INVALID_REQUEST", "followups:errors.noDueDate");
  }
  const locale = workspaceLocale(db, row.workspaceId);
  const timezone = workspaceTimezone(db, row.workspaceId);
  const day = kind === "due" ? row.dueDate : addDays(row.dueDate, -1);
  return {
    title: eventTitle(row, kind, locale),
    description: eventDescription(row, kind, locale),
    start: localTime(day, 9, timezone).toISOString(),
    end: localTime(day, 10, timezone).toISOString(),
    repeat: "none",
    agentMemberId: row.agentMemberId,
  };
}

/** Adds an event in the person's name, woken by the agent that read the document. */
export function createFollowUpEvent(
  db: Database,
  masker: Masker,
  row: EventRow,
  kind: FollowUpEventKind,
  allowedBy: ActivityAllowedBy,
): string {
  const input = followUpEventInput(db, row, kind);
  const id = createEvent(
    db,
    { workspaceId: row.workspaceId, memberId: row.forMemberId },
    input,
  );
  recordChange(db, masker, {
    workspaceId: row.workspaceId,
    agentMemberId: row.agentMemberId,
    forMemberId: row.forMemberId,
    kind: "calendar",
    objectType: "event",
    objectId: id,
    summaryKey: "calendarCreated",
    summaryParams: { title: input.title },
    after: input,
    allowedBy,
  });
  return id;
}
