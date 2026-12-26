import type { DocumentParty } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/id.ts";
import { cardFact, member, personQuestion } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow } from "./card-rows.ts";
import { rejected } from "./fact-review.ts";
import { settleFinding } from "./finding-state.ts";

const askedKeySchema = z.object({ key: z.string() });

export function alreadyKnownOrAsked(
  actor: CardActor,
  cardId: string,
  key: string,
): boolean {
  const fact = actor.db
    .select({ id: cardFact.id })
    .from(cardFact)
    .where(and(eq(cardFact.cardId, cardId), eq(cardFact.key, key)))
    .get();
  if (fact) return true;
  return actor.db
    .select({ payload: personQuestion.payload })
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.cardId, cardId),
        eq(personQuestion.kind, "fact"),
        isNull(personQuestion.answer),
      ),
    )
    .all()
    .some((row) => askedKeySchema.safeParse(row.payload).data?.key === key);
}

/** The uploader, when a human member: they likely know who this is. */
export function humanUploader(
  actor: CardActor,
  addedBy: string | null,
): string[] {
  if (addedBy === null) return [];
  const row = actor.db
    .select({ agentId: member.agentId })
    .from(member)
    .where(
      and(eq(member.id, addedBy), eq(member.workspaceId, actor.workspaceId)),
    )
    .get();
  return row && row.agentId === null ? [addedBy] : [];
}

/** Below this the model only guesses: the next file will say it better. */
export const worthSaying = 50;

/** An open question about what a card is, asked before nobody had to be (D-419). */
function withdrawAbout(actor: CardActor, cardId: string, key: string): void {
  const { db } = actor;
  const open = db
    .select({ id: personQuestion.id, payload: personQuestion.payload })
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.cardId, cardId),
        eq(personQuestion.kind, "fact"),
        isNull(personQuestion.answer),
      ),
    )
    .all();
  for (const { id, payload } of open) {
    if (askedKeySchema.safeParse(payload).data?.key !== key) continue;
    db.delete(personQuestion).where(eq(personQuestion.id, id)).run();
    settleFinding(db, id, true);
  }
}

/**
 * What a party is, in a sentence: it links nothing and decides nothing, so it
 * is written with its source and never asked about.
 */
export function notePartyAbout(
  actor: CardActor,
  cardRow: CardRow,
  party: DocumentParty,
  source: { name: string; path: string; at: Date },
): void {
  const about = party.about;
  if (about === null || about.confidence < worthSaying) return;
  const { db } = actor;
  const locale = workspaceLocale(db, actor.workspaceId);
  const key = translate(locale, "api:people.about.key");
  if (rejected(db, cardRow.id, key, about.text)) return;
  withdrawAbout(actor, cardRow.id, key);
  const known = db
    .select({ id: cardFact.id, confirmed: cardFact.confirmed })
    .from(cardFact)
    .where(and(eq(cardFact.cardId, cardRow.id), eq(cardFact.key, key)))
    .all();
  for (const { id } of known.filter((one) => !one.confirmed)) {
    db.update(cardFact)
      .set({ confirmed: true })
      .where(eq(cardFact.id, id))
      .run();
    settleFinding(db, id, true);
  }
  if (known.length) return;
  db.insert(cardFact)
    .values({
      id: newId(),
      cardId: cardRow.id,
      key,
      value: about.text,
      source: about.fromKnowledge
        ? translate(locale, "api:people.about.fromKnowledge")
        : source.name,
      sourceDocPath: source.path,
      confidence: about.confidence,
      addedByMemberId: null,
      addedAt: source.at,
      confirmed: true,
    })
    .run();
}
