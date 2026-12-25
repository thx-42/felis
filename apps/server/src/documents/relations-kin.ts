import type { DocumentParty } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { card, cardFact } from "../db/schema.ts";
import { birthNames } from "../people/birth-name.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import type { CardActor } from "../people/card-log.ts";
import { sameHome } from "../people/companions.ts";
import { profileOf } from "../people/profile-match.ts";
import { familyOf } from "../people/same-name.ts";
import { fold } from "./fold.ts";
import type { Relation } from "./relations.ts";

const child =
  /^(?:enfants?|fils|filles?(?! au pair)|child(?! (?:minder|care))|children|sons?|daughters?|hij[oa]s?|kind(?:er)?|sohn|tochter|子|子女|子供|子とも|孩子|儿子|女儿|息子|娘)(?![\p{L}])/u;
const parent =
  /^(?:pere|mere|parents?(?! (?:d eleve|company))|father|mother|padres?|madre|vater|mutter|eltern(?:teil)?|父|母|父亲|母亲|親)(?![\p{L}])/u;
const peer =
  /^(?:conjointe?|epoux|epouse|mari|femme(?! de menage)|spouse|husband|wife|conyuge|espos[oa]|ehepartner(?:in)?|ehemann|ehefrau|配偶|配偶者|丈夫|妻子|夫|妻|freres?|s(?:œ|oe)urs?|siblings?|brothers?|sisters?|herman[oa]s?|bruder|schwester|兄弟|姐妹|兄弟姉妹)(?![\p{L}])/u;

type Fields = Parameters<typeof profileOf>[0];
export type Side = { company: boolean; facts: Fields };

/** A family tie, from its word alone or from a « relation · name » key. */
export const isKinTie = (relation: string) =>
  [child, parent, peer].some((one) => one.test(fold(relation)));

/** Spouses, brothers, sisters: the same word from both sides. */
export const isPeerTie = (relation: string) => peer.test(fold(relation));

type Relative = { name: string; facts: Fields };

/**
 * « mère » of a child who bears her name, « conjoint » of a namesake at the
 * same address: the cards already say what the reading was unsure of.
 */
export function kinBacked(
  relation: string,
  one: Relative,
  other: Relative,
): boolean {
  const families = ({ name, facts }: Relative) =>
    [name, ...birthNames([name], facts)].flatMap(
      (said) => familyOf(said) ?? [],
    );
  const theirs = families(other);
  return (
    families(one).some((family) => theirs.includes(family)) &&
    (!isPeerTie(relation) || sameHome(one.facts, other.facts))
  );
}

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

/**
 * The cards a proposed tie is written on: the other party's, or this party's
 * own when the birth dates say it was told backwards. A turned tie carries the
 * other card's name, so the uploader must see both; and, as any tie, it is not
 * written on a card that is still a question (`sure`).
 */
export function oriented(
  { db, workspaceId }: CardActor,
  viewer: CardViewer,
  item: Relation,
  parties: readonly Pick<DocumentParty, "name" | "kind" | "data">[],
  { cards, sure }: Record<"cards" | "sure", readonly Set<string>[]>,
) {
  const factsOf = (id: string) =>
    db.select().from(cardFact).where(eq(cardFact.cardId, id)).all();
  const cardOf = (id: string) =>
    db
      .select()
      .from(card)
      .where(and(eq(card.workspaceId, workspaceId), eq(card.id, id)))
      .all()
      .find((row) => maySeeCard(viewer, row));
  const index = (item.partyId ?? 0) - 1;
  const party = parties[index];
  const others = cards[index] ?? new Set<string>();
  const row = cardOf(item.cardId);
  if (!row || !party) return [];
  const verdict = kinVerdict(
    item.relation,
    {
      company: party.kind === "company",
      facts: [...party.data, ...[...others].flatMap(factsOf)],
    },
    { company: row.kind === "company", facts: factsOf(row.id) },
  );
  if (verdict === "drop") return [];
  if (verdict === "keep") return [{ item, row, others }];
  // The tie holds, told from the other card: write it on the party's own.
  return [...(sure[index] ?? [])].flatMap((id) => {
    const own = cardOf(id);
    if (!own) return [];
    const turned = { ...item, party: row.name, cardId: own.id };
    return [{ item: turned, row: own, others: new Set([row.id]) }];
  });
}
