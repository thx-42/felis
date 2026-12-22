import type { DocumentParty } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { card, cardFact } from "../db/schema.ts";
import type { CardActor } from "../people/card-log.ts";
import { profileOf } from "../people/profile-match.ts";
import { fold } from "./fold.ts";
import type { Relation } from "./relations.ts";

const child =
  /^(?:enfant|fils|fille|child|son|daughter|hij[oa]|kind|sohn|tochter|子|子女|儿子|女儿|息子|娘)(?![\p{L}])/u;
const parent =
  /^(?:pere|mere|parent|father|mother|padre|madre|vater|mutter|elternteil|父|母|父亲|母亲|親)(?![\p{L}])/u;
const peer =
  /^(?:conjointe?|epoux|epouse|mari|femme|spouse|husband|wife|conyuge|espos[oa]|ehepartner(?:in)?|ehemann|ehefrau|配偶|配偶者|丈夫|妻子|夫|妻|frere|soeur|s ur|sibling|brother|sister|herman[oa]|bruder|schwester|兄弟|姐妹|兄弟姉妹)(?![\p{L}])/u;

type Fields = Parameters<typeof profileOf>[0];
export type Side = { company: boolean; facts: Fields };

/** A family tie, from its word alone or from a « relation · name » key. */
export const isKinTie = (relation: string) =>
  [child, parent, peer].some((one) => one.test(fold(relation)));

/** Spouses, brothers, sisters: the same word from both sides. */
export const isPeerTie = (relation: string) => peer.test(fold(relation));

const bornOn = (facts: Fields) =>
  [...(profileOf(facts).get("birthDate") ?? [])][0];

/**
 * What to do with a family tie the model proposes: « conjoint » or « enfant »
 * said alone of a company is no tie, and a « mère » born after her child was
 * written from the other card's side.
 */
export function kinVerdict(
  relation: string,
  party: Side,
  card: Side,
): "keep" | "drop" | "swap" {
  const said = fold(relation);
  const word = [child, parent, peer].find((one) => one.test(said));
  if (!word) return "keep";
  if (party.company || card.company)
    // « parent d’élève », « enfant accueilli » are ties with a school.
    return word !== peer && said.replace(word, "").trim() ? "keep" : "drop";
  const mine = bornOn(party.facts);
  const theirs = bornOn(card.facts);
  if (word === peer || !mine || !theirs || mine === theirs) return "keep";
  return (word === child) === mine < theirs ? "swap" : "keep";
}

/** The card a proposed tie is written on, turned round when its dates say so. */
export function oriented(
  { db, workspaceId }: CardActor,
  item: Relation,
  parties: readonly Pick<DocumentParty, "name" | "kind" | "data">[],
  cards: readonly Set<string>[],
) {
  const factsOf = (id: string) =>
    db.select().from(cardFact).where(eq(cardFact.cardId, id)).all();
  const cardOf = (id: string) =>
    db
      .select()
      .from(card)
      .where(and(eq(card.workspaceId, workspaceId), eq(card.id, id)))
      .get();
  const index = (item.partyId ?? 0) - 1;
  const party = parties[index];
  const others = cards[index] ?? new Set<string>();
  const row = cardOf(item.cardId);
  if (!row || !party) return null;
  const verdict = kinVerdict(
    item.relation,
    {
      company: party.kind === "company",
      facts: [...party.data, ...[...others].flatMap(factsOf)],
    },
    { company: row.kind === "company", facts: factsOf(row.id) },
  );
  if (verdict === "drop") return null;
  if (verdict === "keep") return { item, row, others };
  // The tie holds, told from the other card: write it on the party's own.
  const own = cardOf([...others][0] ?? "");
  if (!own) return null;
  return {
    item: { ...item, party: row.name, cardId: own.id },
    row: own,
    others: new Set([row.id]),
  };
}
