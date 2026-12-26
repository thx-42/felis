import { type FollowUp, followUpSchema } from "@felis/shared";
import { and, asc, eq, isNotNull, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { documentText, followUp, member } from "../db/schema.ts";
import { workspaceToday } from "../db/workspace-timezone.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { documentNameOf } from "./events.ts";
import {
  isGroundedFollowUp,
  isStaleFollowUp,
  isValidDueDate,
} from "./grounding.ts";
import { addDays } from "./times.ts";

export type FollowUpRow = typeof followUp.$inferSelect;

export type ReadingFollowUp = {
  title: string;
  due: string | null;
  dueConfidence: number;
  replyTo: string | null;
  replyConfidence: number;
  question: string | null;
  draft: "prepare" | "offer" | "none";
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
    draft: row.draft,
    draftOffered: row.draftMode !== null && row.draft === null,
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

/** A passport to renew in eight years is nobody's business before that. */
const aheadDays = 180;

export function listProposedFollowUps(
  db: Database,
  workspaceId: string,
  memberId: string,
): FollowUp[] {
  const soon = addDays(workspaceToday(db, workspaceId), aheadDays);
  return db
    .select()
    .from(followUp)
    .where(
      and(
        // Something to answer or to write now does not wait for the date.
        or(
          isNull(followUp.dueDate),
          lte(followUp.dueDate, soon),
          isNotNull(followUp.replyTo),
          isNotNull(followUp.question),
          isNotNull(followUp.draftMode),
        ),
        eq(followUp.workspaceId, workspaceId),
        eq(followUp.forMemberId, memberId),
        eq(followUp.status, "proposed"),
      ),
    )
    .orderBy(asc(followUp.createdAt), asc(followUp.id))
    .all()
    .map(toFollowUpView);
}

type Proposal = {
  title: string;
  dueDate: string | null;
  dueConfidence: number;
  replyTo: string | null;
  replyConfidence: number;
  question: string | null;
  draftMode: "prepare" | "offer" | null;
};

function proposalOf(input: ReadingFollowUp): Proposal {
  const due =
    input.due !== null && isValidDueDate(input.due) ? input.due : null;
  return {
    title: input.title.trim(),
    dueDate: due,
    dueConfidence: input.dueConfidence,
    replyTo: input.replyTo?.trim() || null,
    replyConfidence: input.replyConfidence,
    question: input.question?.trim() || null,
    draftMode: input.draft === "none" ? null : input.draft,
  };
}

function followUpsForDocument(
  db: Database,
  scope: string,
  path: string,
): FollowUpRow[] {
  return db
    .select()
    .from(followUp)
    .where(and(eq(followUp.libraryKey, scope), eq(followUp.docPath, path)))
    .orderBy(asc(followUp.createdAt), asc(followUp.id))
    .all();
}

function retireFollowUps(db: Database, rows: FollowUpRow[]): void {
  for (const row of rows) {
    db.delete(followUp).where(eq(followUp.id, row.id)).run();
  }
}

/** Read again, the file calls for nothing any more: what is still open goes. */
export function dropProposedFollowUps(
  db: Database,
  target: LibraryTarget,
  path: string,
): void {
  const rows = followUpsForDocument(db, libraryKey(target), path);
  retireFollowUps(
    db,
    rows.filter((row) => row.status === "proposed"),
  );
}

function updateProposal(
  db: Database,
  row: FollowUpRow,
  proposal: Proposal,
): void {
  db.update(followUp)
    .set({
      title: proposal.title,
      dueDate: proposal.dueDate,
      dueConfidence: proposal.dueConfidence,
      replyTo: proposal.replyTo,
      replyConfidence: proposal.replyConfidence,
      question: proposal.question,
      draftMode: proposal.draftMode,
      // A draft about another deadline would mislead.
      ...(row.title === proposal.title && row.dueDate === proposal.dueDate
        ? {}
        : { draft: null }),
    })
    .where(eq(followUp.id, row.id))
    .run();
}

/**
 * After a document was read: proposes its follow-up to the human who added it.
 * A re-read updates an open proposal, retires one whose deadline vanished, and
 * never touches a decision already made on the document.
 * Nothing else happens by itself: a file's text must never reach an agenda,
 * which wakes an agent, without that person's click.
 */
export function recordFollowUpForReading(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
  input: {
    followUp: ReadingFollowUp;
    addedBy: string | null;
    readerMemberId: string;
    documentDate?: string | null;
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
  const proposal = proposalOf(input.followUp);
  const scope = libraryKey(target);
  const file = deps.db
    .select({ addedAt: documentText.addedAt })
    .from(documentText)
    .where(and(eq(documentText.libraryKey, scope), eq(documentText.path, path)))
    .get();
  // What was decided about a deleted file says nothing of a new one there.
  const existing = followUpsForDocument(deps.db, scope, path).filter(
    (row) => !file || row.createdAt >= file.addedAt,
  );
  // A decision already made on this document is final across re-readings.
  if (existing.some((row) => row.status !== "proposed")) return;
  const open = existing.filter((row) => row.status === "proposed");
  const previous = open[0];
  // A deadline that disappeared on re-read leaves no stale open card behind.
  if (previous && previous.dueDate !== null && proposal.dueDate === null) {
    retireFollowUps(deps.db, open);
    return;
  }
  if (proposal.title === "" || !isGroundedFollowUp(proposal)) return;
  if (isStaleFollowUp(proposal.dueDate, input.documentDate ?? null)) {
    retireFollowUps(deps.db, open);
    return;
  }
  if (previous) {
    updateProposal(deps.db, previous, proposal);
    retireFollowUps(deps.db, open.slice(1));
    return;
  }
  const row: FollowUpRow = {
    id: newId(),
    workspaceId,
    libraryKey: scope,
    docPath: path,
    forMemberId: addedBy,
    agentMemberId: input.readerMemberId,
    title: proposal.title,
    dueDate: proposal.dueDate,
    dueConfidence: proposal.dueConfidence,
    replyTo: proposal.replyTo,
    replyConfidence: proposal.replyConfidence,
    question: proposal.question,
    draftMode: proposal.draftMode,
    draft: null,
    status: "proposed",
    done: {},
    createdAt: new Date(),
    decidedAt: null,
  };
  deps.db.insert(followUp).values(row).run();
}
