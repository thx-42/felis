import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { cardFact, rejectedFact } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import type { CardRow } from "./card-rows.ts";
import { settleFinding } from "./finding-state.ts";

function normalized(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
}

export function rejected(
  db: Database,
  cardId: string,
  key: string,
  value: string,
) {
  return !!db
    .select()
    .from(rejectedFact)
    .where(
      and(
        eq(rejectedFact.cardId, cardId),
        eq(rejectedFact.key, normalized(key)),
        eq(rejectedFact.value, normalized(value)),
      ),
    )
    .get();
}

/** Every value refused under one key, read once for a whole document. */
export function refusals(db: Database, key: string) {
  const refused = new Set(
    db
      .select({ cardId: rejectedFact.cardId, value: rejectedFact.value })
      .from(rejectedFact)
      .where(eq(rejectedFact.key, normalized(key)))
      .all()
      .map((row) => `${row.cardId} ${row.value}`),
  );
  return (cardId: string, value: string) =>
    refused.has(`${cardId} ${normalized(value)}`);
}

export function rememberRejection(
  db: Database,
  cardId: string,
  input: { key: string; value: string },
) {
  db.insert(rejectedFact)
    .values({
      cardId,
      key: normalized(input.key),
      value: normalized(input.value),
    })
    .onConflictDoNothing()
    .run();
}

export function reviewFact(
  actor: CardActor,
  row: CardRow,
  id: string,
  confirm: boolean,
) {
  const { db } = actor;
  db.transaction(() => {
    const where = and(eq(cardFact.id, id), eq(cardFact.cardId, row.id));
    const fact = db.select().from(cardFact).where(where).get();
    if (!fact) throw new AppError("NOT_FOUND", "api:errors.notFound");
    if (fact.confirmed)
      throw new AppError("ALREADY_DECIDED", "api:errors.cardQuestionAnswered");
    if (confirm) {
      db.run(sql`UPDATE card_fact SET human_review = 1 WHERE id = ${id}`);
      db.update(cardFact).set({ confirmed: true }).where(where).run();
    } else {
      rememberRejection(db, row.id, fact);
      // The foreign key also retires the document relation.
      db.delete(cardFact).where(where).run();
    }
    settleFinding(db, id, confirm);
    logCardChange(actor, {
      objectId: row.id,
      summaryKey: confirm ? "factConfirmed" : "factRejected",
      summaryParams: { name: row.name },
      before: fact,
      after: { id, confirmed: confirm, rejected: !confirm },
    });
  });
}
