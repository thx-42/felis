import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  card,
  cardAlias,
  cardFact,
  personQuestion,
  rejectedFact,
} from "../db/schema.ts";
import type { CardActor } from "../people/card-log.ts";
import { sameWords } from "../people/same-name.ts";
import { fold } from "./fold.ts";
import { isKinTie } from "./relations-kin.ts";

const separator = " · ";
const maxKey = 100;
const askedSchema = z.object({ key: z.string() });

/** « même personne », « same company », 本人: who a card is, not whom it knows. */
const identity =
  /(?:^|\s)(?:meme|same|mism[ao]|gleiche[rs]?|selbe)\s+(?:personne|person|persona|individu|societe|entreprise|agence|organisme|entite|etablissement|company|organi[sz]ation|agency|entity|empresa|entidad|firma|unternehmen)(?:\s|$)|本人|同一(?:人|個人|个人|会社|公司|企業|企业|法人|機関|机构|組織|组织|団体)/u;

export const claimsIdentity = (relation: string) =>
  identity.test(fold(relation));

/** The evidence quotes another party and never this one: a slip of number. */
export function aboutAnother(
  item: { party: string; toParty?: string | undefined; evidence: string },
  parties: readonly { name: string }[],
): boolean {
  const said = new Set(fold(item.evidence).split(" "));
  const quoted = (name: string) =>
    fold(name)
      .split(" ")
      .some((word) => word.length >= 3 && said.has(word));
  return (
    !quoted(item.party) &&
    // The other side of the tie may well be the one quoted.
    !quoted(item.toParty ?? "") &&
    parties.some((party) => party.name !== item.party && quoted(party.name))
  );
}

const askedKey = (row: { payload: unknown }) =>
  askedSchema.safeParse(row.payload).data?.key ?? "";

/** « conjoint », of a « conjoint · Anne » key. */
const wordOf = (key: string) => fold(key.split(separator)[0] ?? "");

/** « client on the same invoice » neither says nor settles that two people are married. */
const speaksFor = (said: string, of: string) => isKinTie(said) || !isKinTie(of);

type Tie = {
  key: string;
  factId?: string;
  confirmed: boolean;
  confidence: number;
};

function namesOf({ db }: CardActor, id: string): string[] {
  const row = db.select().from(card).where(eq(card.id, id)).get();
  const aliases = db
    .select({ name: cardAlias.name })
    .from(cardAlias)
    .where(eq(cardAlias.cardId, id))
    .all();
  return [...(row ? [row.name] : []), ...aliases.map((one) => one.name)];
}

/** Whether a « relation · name » key names this other one. */
function names(key: string, others: readonly string[]): boolean {
  const at = key.indexOf(separator);
  if (at < 0) return false;
  const name = key.slice(at + separator.length);
  return others.some(
    (one) =>
      sameWords(one, name) || (key.length >= maxKey && one.startsWith(name)),
  );
}

/** What is already said, asked or refused between one card and these names. */
function tiesOf(actor: CardActor, cardId: string, others: readonly string[]) {
  const { db } = actor;
  const facts: Tie[] = db
    .select()
    .from(cardFact)
    .where(eq(cardFact.cardId, cardId))
    .all()
    .filter((row) => names(row.key, others))
    .map((row) => ({ ...row, factId: row.id }));
  const questions = db
    .select()
    .from(personQuestion)
    .where(
      and(eq(personQuestion.cardId, cardId), eq(personQuestion.kind, "fact")),
    )
    .all()
    .filter((row) => names(askedKey(row), others));
  const refused = db
    .select({ key: rejectedFact.key })
    .from(rejectedFact)
    .where(eq(rejectedFact.cardId, cardId))
    .all()
    .map((row) => row.key)
    .filter((key) => names(key, others));
  return { facts, questions, refused };
}

/** A tie said for sure takes the place of guesses, and of itself said less surely. */
function replaceTies(
  { db }: CardActor,
  facts: readonly Tie[],
  item: { relation: string; confidence: number },
) {
  for (const { factId, confirmed, key, confidence } of facts) {
    const surer =
      wordOf(key) === fold(item.relation) && confidence < item.confidence;
    if (factId && (surer || (!confirmed && speaksFor(item.relation, key))))
      db.delete(cardFact).where(eq(cardFact.id, factId)).run();
  }
}

/**
 * The model words one tie a hundred ways (« conjoint », « même foyer »…). Two
 * cards are one subject: a doubt about them is asked once, never again once it
 * is known, answered or refused, and a surer reading replaces a weaker one.
 */
export function knownTies(actor: CardActor) {
  // One document may say two things of a pair: only earlier ones count.
  const fresh = new Set<string>();
  const pair = (from: string, to: Iterable<string>) =>
    [...to].map((id) => `${from}>${id}`);
  const both = (
    cardId: string,
    others: ReadonlySet<string>,
    party: string,
  ) => ({
    mine: tiesOf(actor, cardId, [
      party,
      ...[...others].flatMap((id) => namesOf(actor, id)),
    ]),
    theirs: [...others].map((id) => tiesOf(actor, id, namesOf(actor, cardId))),
  });
  return {
    /** Nothing new to say or to ask about these two. */
    covers(
      cardId: string,
      others: ReadonlySet<string>,
      item: { party: string; relation: string; confidence: number },
      doubtful: boolean,
    ): boolean {
      const { mine, theirs } = both(cardId, others, item.party);
      // Someone said no to these very words: no evidence brings them back.
      if (mine.refused.some((key) => wordOf(key) === fold(item.relation)))
        return true;
      if (pair(cardId, others).some((one) => fresh.has(one))) return false;
      if (!doubtful)
        return mine.facts.some(
          (one) =>
            one.confidence >= item.confidence &&
            speaksFor(one.key, item.relation),
        );
      return [mine, ...theirs].some(
        (one) => one.facts.length || one.questions.length || one.refused.length,
      );
    },
    /** A sure tie answers the open questions and replaces the unreviewed guesses. */
    settle(
      cardId: string,
      others: ReadonlySet<string>,
      item: { party: string; relation: string; confidence: number },
    ) {
      const { mine, theirs } = both(cardId, others, item.party);
      for (const { questions } of [mine, ...theirs])
        for (const { id } of questions.filter((one) =>
          speaksFor(item.relation, askedKey(one)),
        ))
          actor.db
            .delete(personQuestion)
            .where(
              and(eq(personQuestion.id, id), isNull(personQuestion.answer)),
            )
            .run();
      replaceTies(actor, mine.facts, item);
    },
    propose(cardId: string, others: ReadonlySet<string>) {
      for (const one of pair(cardId, others)) fresh.add(one);
    },
  };
}
