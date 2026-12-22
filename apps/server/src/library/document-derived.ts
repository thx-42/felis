import { documentPartySchema } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { followUp, personQuestion } from "../db/schema.ts";
import { followUpEventInput } from "../follow-ups/events.ts";
import { parseDone } from "../follow-ups/store.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import { factPayloadSchema } from "../people/fact-question.ts";
import { matchPayloadSchema } from "../people/match-payload.ts";
import { eventsOf } from "../proactive/planned-events.ts";
import { sqliteOf } from "./document-index.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

/** What felis drew from one file and takes back when the file is deleted. */

type FactRow = { id: string; key: string; card_id: string };

/**
 * Facts only this file says, that no person reviewed. A fact also read in
 * another file stays, and the database moves its source there.
 */
export function factsOnlyFrom(
  db: Database,
  target: LibraryTarget,
  path: string,
): FactRow[] {
  const scope = libraryKey(target);
  // A personal library may hold the same path: only the workspace's own
  // library is named by a fact that has no observation.
  const workspaceId = typeof target === "string" ? target : "";
  return sqliteOf(db)
    .prepare(
      `SELECT f.id, f.key, f.card_id FROM card_fact f
         JOIN card c ON c.id = f.card_id
        WHERE f.human_review = 0 AND (
          (EXISTS (SELECT 1 FROM party_observation o WHERE o.fact_id = f.id
              AND o.library_key = @scope AND o.path = @path)
           AND NOT EXISTS (SELECT 1 FROM party_observation o WHERE o.fact_id = f.id
              AND NOT (o.library_key = @scope AND o.path = @path)))
          OR (f.source_doc_path = @path AND c.workspace_id = @workspaceId
           AND NOT EXISTS (SELECT 1 FROM party_observation o WHERE o.fact_id = f.id)))`,
    )
    .all({ scope, path, workspaceId }) as FactRow[];
}

/** The same facts as the person may read them: hidden cards are not named. */
export function visibleFacts(
  db: Database,
  facts: readonly FactRow[],
  viewer: CardViewer,
): { card: string; key: string }[] {
  const find = sqliteOf(db).prepare(
    `SELECT name, member_id AS memberId, owner_member_id AS ownerMemberId,
            circle_id AS circleId, id FROM card WHERE id = ?`,
  );
  return facts.flatMap((fact) => {
    const card = find.get(fact.card_id) as
      | (Parameters<typeof maySeeCard>[1] & { name: string })
      | undefined;
    return card && maySeeCard(viewer, card)
      ? [{ card: card.name, key: fact.key }]
      : [];
  });
}

/** Upcoming agenda entries made from this file and left as they were made. */
export function remindersFrom(
  db: Database,
  target: LibraryTarget,
  path: string,
  now = new Date(),
) {
  const rows = db
    .select()
    .from(followUp)
    .where(
      and(
        eq(followUp.libraryKey, libraryKey(target)),
        eq(followUp.docPath, path),
        eq(followUp.status, "done"),
      ),
    )
    .all();
  return rows.flatMap((row) => {
    const done = parseDone(row.done);
    const kinds = [
      ...(done.calendar ? (["due"] as const) : []),
      ...(done.reminder ? (["reminder"] as const) : []),
    ];
    const events = eventsOf(db, row.workspaceId);
    return kinds.flatMap((kind) => {
      if (row.dueDate === null) return [];
      const made = followUpEventInput(db, row, kind);
      return events.filter(
        (event) =>
          event.createdByMemberId === row.forMemberId &&
          event.title === made.title &&
          event.description === made.description &&
          event.startsAt > now,
      );
    });
  });
}

/** Questions nobody answered yet about what this file says. */
export function withdrawQuestions(
  db: Database,
  target: LibraryTarget,
  path: string,
): void {
  const scope = libraryKey(target);
  const open = db
    .select()
    .from(personQuestion)
    .where(isNull(personQuestion.answer))
    .all();
  const isThis = (one: { libraryKey: string; path: string }) =>
    one.libraryKey === scope && one.path === path;
  for (const row of open) {
    const where = eq(personQuestion.id, row.id);
    if (row.kind === "fact") {
      const fact = factPayloadSchema.safeParse(row.payload);
      if (
        fact.success &&
        row.workspaceId === scope &&
        fact.data.sourceDocPath === path
      )
        db.delete(personQuestion).where(where).run();
      continue;
    }
    const match = matchPayloadSchema.safeParse(row.payload);
    if (!match.success) continue;
    const { others = [], ...first } = match.data;
    const [next, ...rest] = [first, ...others].filter((one) => !isThis(one));
    if (!next) db.delete(personQuestion).where(where).run();
    else if (rest.length < others.length) {
      db.update(personQuestion)
        .set({
          payload: {
            ...next,
            party: documentPartySchema.parse(next.party),
            ...(rest.length > 0 && { others: rest }),
          },
        })
        .where(where)
        .run();
    }
  }
}
