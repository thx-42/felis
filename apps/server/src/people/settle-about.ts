import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { cardFact, personQuestion } from "../db/schema.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { factPayloadSchema } from "./fact-question.ts";
import { rejected } from "./fact-review.ts";
import { settleFinding } from "./finding-state.ts";
import { worthSaying } from "./party-about.ts";

/**
 * Questions about what a card is, asked before nobody had to be (D-419): each
 * is settled as a new reading would, without reading the file again.
 */
export function settleAboutQuestions(db: Database): void {
  const keys = new Set(
    Object.values(
      perLocale((locale) => translate(locale, "api:people.about.key")),
    ),
  );
  const open = db
    .select()
    .from(personQuestion)
    .where(and(eq(personQuestion.kind, "fact"), isNull(personQuestion.answer)))
    .orderBy(personQuestion.createdAt)
    .all();
  db.transaction(() => {
    for (const { id, cardId, payload, createdAt } of open) {
      const fact = factPayloadSchema.safeParse(payload).data;
      if (!cardId || !fact?.sourceDocPath || !keys.has(fact.key)) continue;
      const { broughtBy: _, ...said } = fact;
      const known = db
        .select({ id: cardFact.id })
        .from(cardFact)
        .where(and(eq(cardFact.cardId, cardId), eq(cardFact.key, fact.key)))
        .get();
      const kept =
        fact.confidence >= worthSaying &&
        !known &&
        !rejected(db, cardId, fact.key, fact.value);
      if (kept)
        db.insert(cardFact)
          .values({
            ...said,
            id: newId(),
            cardId,
            addedAt: createdAt,
            confirmed: true,
          })
          .run();
      db.delete(personQuestion).where(eq(personQuestion.id, id)).run();
      settleFinding(db, id, kept);
    }
  });
}
