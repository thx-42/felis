import { type FollowUp, followUpSchema } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { followUp, member } from "../db/schema.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { documentNameOf } from "./events.ts";

export type FollowUpRow = typeof followUp.$inferSelect;

export type ReadingFollowUp = {
  title: string;
  due: string | null;
  dueConfidence: number;
  replyTo: string | null;
  replyConfidence: number;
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

/**
 * After a document was read: proposes its follow-up to the human who added it.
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
    status: "proposed",
    done: {},
    createdAt: new Date(),
    decidedAt: null,
  };
  deps.db.insert(followUp).values(row).run();
}
