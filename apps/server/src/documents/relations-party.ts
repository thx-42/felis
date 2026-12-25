import type { DocumentParty } from "@felis/shared";
import type { z } from "zod";
import { fold } from "./fold.ts";
import type { modelRelationSchema } from "./reading-types.ts";
import type { Relation } from "./relations.ts";
import { isPeerTie } from "./relations-kin.ts";

type Named = { name: string };
type Party = Pick<DocumentParty, "name" | "kind" | "role">;

const nameWords = (name: string) =>
  fold(name)
    .split(" ")
    .filter((word) => word.length > 3);

/** « client » is the role « cliente » too, and « titulaire du compte » is « titulaire ». */
function saysRole(relation: string, role: string | null | undefined) {
  const [said, own] = [fold(relation), fold(role ?? "")];
  if (!own) return false;
  return (
    said === own ||
    said.startsWith(`${own} `) ||
    // Not « employé », prefix of « employeur », nor « assuré » of « assureur ».
    (own.startsWith(said) && /^(?:e?s|e|a|in)$/u.test(own.slice(said.length)))
  );
}

/**
 * The two ends of a tie, put right when the answer itself shows them wrong:
 * - « Amazon, client of Julien » where Julien is the file's client: told backwards;
 * - « the bank, spouse of Julien »: the spouse is the one other person the clue names.
 */
export function rightEnds(
  relation: string,
  evidence: string,
  [from, to]: readonly [number, number],
  parties: readonly Party[],
): [number, number] | null {
  const [one, other] = [parties[from - 1], parties[to - 1]];
  if (!one || !other || from === to) return null;
  if (
    isPeerTie(relation) &&
    one.kind === "company" &&
    other.kind === "person"
  ) {
    const clue = new Set(fold(evidence).split(" "));
    const named = parties.flatMap((party, index) =>
      party.kind === "person" &&
      index + 1 !== to &&
      nameWords(party.name).length > 0 &&
      nameWords(party.name).every((word) => clue.has(word))
        ? [index + 1]
        : [],
    );
    return named.length === 1 && named[0] ? [named[0], to] : null;
  }
  return saysRole(relation, other.role) && !saysRole(relation, one.role)
    ? [to, from]
    : [from, to];
}

/** A short card id means nothing to a person: « card c4 » reads by its name. */
function readable(text: string, names: ReadonlyMap<string, string>) {
  return text.replace(/\bc\d+\b/g, (id) => names.get(id) ?? id).slice(0, 500);
}

/** The model's ties, by position and short card id, told by name and real id. */
export function namedRelations(
  relations: readonly z.infer<typeof modelRelationSchema>[],
  parties: readonly Party[],
  ids: ReadonlyMap<string, string>,
  names: ReadonlyMap<string, string> = new Map(),
): Relation[] {
  return relations.flatMap(({ partyId, toPartyId, cardId, ...rest }) => {
    const said = { ...rest, evidence: readable(rest.evidence, names) };
    if (toPartyId && parties[toPartyId - 1]) {
      const { relation, evidence } = said;
      const ends = [partyId, toPartyId] as const;
      const [from, to] = rightEnds(relation, evidence, ends, parties) ?? [];
      const party = parties[(from ?? 0) - 1]?.name;
      const toParty = parties[(to ?? 0) - 1]?.name;
      if (!from || !to || !party || !toParty) return [];
      const tie = { partyId: from, party, toPartyId: to, toParty };
      return [{ ...said, ...tie, cardId: "" }];
    }
    const party = parties[partyId - 1];
    const card = ids.get(cardId ?? "");
    return party && card
      ? [{ ...said, partyId, party: party.name, cardId: card }]
      : [];
  });
}

/** A tie between two parties, on every card the other one was given (a couple has two). */
export function betweenParties(
  relations: readonly Relation[],
  parties: readonly Named[],
  cards: readonly ReadonlySet<string>[],
): Relation[] {
  return relations.flatMap((item) => {
    if (item.toPartyId === undefined) return item.cardId ? [item] : [];
    const index = item.toPartyId - 1;
    if (parties[index]?.name !== item.toParty) return [];
    return [...(cards[index] ?? [])].map((cardId) => ({ ...item, cardId }));
  });
}
