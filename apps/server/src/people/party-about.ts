import type { DocumentParty } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/id.ts";
import { cardFact, member, personQuestion } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow } from "./card-rows.ts";
import { askFact } from "./fact-question.ts";
import { rejected } from "./fact-review.ts";

const askedKeySchema = z.object({ key: z.string() });

/** Below this, what the agent knows by itself is asked, not written (D-306). */
const sureEnough = 80;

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

/**
 * Notes on a card what the party is. Read in the document, or known well
 * enough by the model, it is written (unconfirmed below 100); a guess is asked to the
 * one who brought the document and the admins.
 */
export function notePartyAbout(
  actor: CardActor,
  cardRow: CardRow,
  party: DocumentParty,
  source: { name: string; path: string; addedBy: string | null; at: Date },
): void {
  const about = party.about;
  if (about === null) return;
  const locale = workspaceLocale(actor.db, actor.workspaceId);
  const key = translate(locale, "api:people.about.key");
  if (
    rejected(actor.db, cardRow.id, key, about.text) ||
    alreadyKnownOrAsked(actor, cardRow.id, key)
  )
    return;
  const origin = about.fromKnowledge
    ? translate(locale, "api:people.about.fromKnowledge")
    : source.name;
  const input = {
    key,
    value: about.text,
    source: origin,
    sourceDocPath: source.path,
    confidence: about.confidence,
  };
  if (about.fromKnowledge && about.confidence < sureEnough) {
    askFact(actor, cardRow, input, humanUploader(actor, source.addedBy));
    return;
  }
  actor.db
    .insert(cardFact)
    .values({
      id: newId(),
      cardId: cardRow.id,
      ...input,
      addedByMemberId: null,
      addedAt: source.at,
      // Sure at 100: nothing to ask (D-315).
      confirmed: about.confidence >= 100,
    })
    .run();
}
