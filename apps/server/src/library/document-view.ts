import type {
  DocumentComment,
  DocumentNext,
  DocumentNote,
  DocumentPartyView,
  DocumentPerson,
} from "@felis/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { agent, followUp, member, user } from "../db/schema.ts";
import { classifiedByName } from "./agent-name.ts";
import type { StoredDocument } from "./document-note.ts";

const sameName = (one: string, other: string) =>
  one.localeCompare(other, undefined, { sensitivity: "base" }) === 0;

/** A member's name: an agent's own, a person's account name, or a guest's. */
export async function memberLabel(
  db: Database,
  memberId: string | null,
): Promise<string | null> {
  if (memberId === null) return null;
  const row = db
    .select({
      agentId: member.agentId,
      displayName: member.displayName,
      userName: user.name,
    })
    .from(member)
    .leftJoin(user, eq(user.id, member.userId))
    .where(eq(member.id, memberId))
    .get();
  if (!row) return null;
  if (row.agentId !== null) return classifiedByName(db, memberId);
  return row.userName ?? row.displayName ?? null;
}

/** Each comment with its author's name, and whether an agent wrote it. */
export async function commentsOf(
  db: Database,
  workspaceId: string,
  notes: readonly DocumentNote[],
): Promise<DocumentComment[]> {
  const authors = new Map<string, { by: string; agent: boolean }>();
  for (const note of notes) {
    if (authors.has(note.by)) continue;
    const seat = db
      .select({ memberId: member.id })
      .from(member)
      .innerJoin(agent, eq(agent.id, member.agentId))
      .where(
        and(eq(agent.handle, note.by), eq(member.workspaceId, workspaceId)),
      )
      .get();
    if (seat) {
      const name = await classifiedByName(db, seat.memberId);
      authors.set(note.by, { by: name ?? note.by, agent: true });
      continue;
    }
    const person = db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.handle, note.by))
      .get();
    authors.set(note.by, { by: person?.name ?? note.by, agent: false });
  }
  return notes.map((note) => ({
    ...note,
    ...(authors.get(note.by) ?? { by: note.by, agent: false }),
  }));
}

/**
 * The file's parties with their part in it, each tied to the card it was
 * linked to; cards linked by hand come after, without a part.
 */
export function partiesOf(
  stored: StoredDocument,
  people: readonly DocumentPerson[],
): DocumentPartyView[] {
  const used = new Set<string>();
  const parties = stored.parties.map((party) => {
    const card = people.find(
      (one) => !used.has(one.cardId) && sameName(one.name, party.name),
    );
    if (card) used.add(card.cardId);
    return { ...party, cardId: card?.cardId ?? null };
  });
  const rest = people
    .filter((one) => !used.has(one.cardId))
    .map((one) => ({
      name: one.name,
      kind: one.kind === "company" ? ("company" as const) : ("person" as const),
      role: null,
      about: null,
      cardId: one.cardId,
    }));
  return [...parties, ...rest];
}

/** What comes next for the file: the agent's task, or its question (D-307). */
export function nextOf(
  db: Database,
  scope: string,
  path: string,
): DocumentNext | null {
  const row = db
    .select()
    .from(followUp)
    .where(and(eq(followUp.libraryKey, scope), eq(followUp.docPath, path)))
    .orderBy(desc(followUp.createdAt))
    .get();
  if (!row) return null;
  const state =
    row.cardId !== null
      ? "task"
      : row.status === "proposed"
        ? "question"
        : row.status;
  return {
    title: row.title,
    due: row.dueDate,
    state,
    question: row.question,
    cardId: row.cardId,
    followUpId: row.id,
  };
}
