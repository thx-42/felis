import {
  type FollowUp,
  followUpSchema,
  mergeForThem,
  rolesOf,
} from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { followUp, member } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { createFollowUpEvent, documentNameOf } from "./events.ts";
import { canTakeOn, takeOnFollowUp } from "./task.ts";
import { localTime } from "./times.ts";

export type FollowUpRow = typeof followUp.$inferSelect;

export type ReadingFollowUp = {
  title: string;
  due: string | null;
  dueConfidence: number;
  replyTo: string | null;
  replyConfidence: number;
  question: string | null;
};

const storedDoneSchema = z.object({
  calendar: z.enum(["alone", "chosen"]).optional(),
  reminder: z.boolean().optional(),
  mail: z.boolean().optional(),
  text: z.boolean().optional(),
});
export type StoredDone = z.infer<typeof storedDoneSchema>;

export function parseDone(value: unknown): StoredDone {
  return storedDoneSchema.safeParse(value).data ?? {};
}

/** The row as the API and Today see it. */
export function toFollowUpView(row: FollowUpRow): FollowUp {
  const done = parseDone(row.done);
  return followUpSchema.parse({
    id: row.id,
    status: row.status,
    title: row.title,
    document: { path: row.docPath, name: documentNameOf(row.docPath) },
    dueDate: row.dueDate,
    dueConfidence: row.dueConfidence,
    replyTo: row.replyTo,
    replyConfidence: row.replyConfidence,
    question: row.question,
    done: {
      calendar: done.calendar ?? null,
      reminder: done.reminder === true,
      mail: done.mail === true,
    },
  });
}

export function findFollowUp(
  db: Database,
  id: string,
): FollowUpRow | undefined {
  return db.select().from(followUp).where(eq(followUp.id, id)).get();
}

export function listProposedFollowUps(
  db: Database,
  workspaceId: string,
  memberId: string,
): FollowUp[] {
  return db
    .select()
    .from(followUp)
    .where(
      and(
        eq(followUp.workspaceId, workspaceId),
        eq(followUp.forMemberId, memberId),
        eq(followUp.status, "proposed"),
      ),
    )
    .orderBy(asc(followUp.createdAt), asc(followUp.id))
    .all()
    .map(toFollowUpView);
}

/** The owner always may; anyone else when their roles' "for them" says yes. */
export function mayAddCalendarAlone(
  db: Database,
  workspaceId: string,
  memberId: string,
): boolean {
  const book = readRoleBook(db, workspaceId);
  const seat = book.members.find((one) => one.id === memberId);
  if (!seat || seat.agent) return false;
  if (seat.owner) return true;
  const roles = rolesOf(book, memberId).filter((role) => !role.team);
  return mergeForThem(roles.map((role) => role.forThem)).calendar === "y";
}

function maybeAddCalendarAlone(
  db: Database,
  row: FollowUpRow,
  masker: Masker,
): void {
  if (row.dueDate === null || row.dueConfidence < 90) return;
  if (!mayAddCalendarAlone(db, row.workspaceId, row.forMemberId)) return;
  const timezone = workspaceTimezone(db, row.workspaceId);
  if (localTime(row.dueDate, 9, timezone) <= new Date()) return;
  createFollowUpEvent(db, masker, row, "due", {
    type: "confidence",
    value: row.dueConfidence,
  });
  const done = { ...parseDone(row.done), calendar: "alone" as const };
  db.update(followUp).set({ done }).where(eq(followUp.id, row.id)).run();
}

/**
 * After a document was read: the reading agent takes its follow-up on when it
 * is sure of it, else proposes it to the human who added it; a sure deadline
 * goes to their agenda when their roles allow it (D-303, D-307).
 */
export function recordFollowUpForReading(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
  input: {
    followUp: ReadingFollowUp;
    addedBy: string | null;
    readerMemberId: string;
    masker: Masker;
  },
): void {
  const addedBy = input.addedBy;
  if (addedBy === null) return;
  const workspaceId = workspaceOfLibrary(deps.db, target);
  const person = deps.db
    .select({ agentId: member.agentId })
    .from(member)
    .where(and(eq(member.id, addedBy), eq(member.workspaceId, workspaceId)))
    .get();
  if (!person || person.agentId !== null) return;
  const scope = libraryKey(target);
  const followed = deps.db
    .select({ id: followUp.id })
    .from(followUp)
    .where(
      and(
        eq(followUp.libraryKey, scope),
        eq(followUp.docPath, path),
        eq(followUp.status, "proposed"),
      ),
    )
    .get();
  // One open card per file; a new reading after a decision proposes again.
  if (followed) return;
  const row: FollowUpRow = {
    id: newId(),
    workspaceId,
    libraryKey: scope,
    docPath: path,
    forMemberId: addedBy,
    agentMemberId: input.readerMemberId,
    title: input.followUp.title.trim(),
    dueDate: input.followUp.due,
    dueConfidence: input.followUp.dueConfidence,
    replyTo: input.followUp.replyTo,
    replyConfidence: input.followUp.replyConfidence,
    question: input.followUp.question?.trim() || null,
    cardId: null,
    status: "proposed",
    done: {},
    createdAt: new Date(),
    decidedAt: null,
  };
  deps.db.insert(followUp).values(row).run();
  maybeAddCalendarAlone(deps.db, row, input.masker);
  // Sure of what to do: the agent takes it on; else Today asks first (D-307).
  if (canTakeOn(row))
    takeOnFollowUp(deps.db, findFollowUp(deps.db, row.id) ?? row);
}
