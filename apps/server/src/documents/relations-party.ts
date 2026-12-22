import type { z } from "zod";
import type { modelRelationSchema } from "./reading-types.ts";
import type { Relation } from "./relations.ts";

type Named = { name: string };

/** The model's ties, by position and short card id, told by name and real id. */
export function namedRelations(
  relations: readonly z.infer<typeof modelRelationSchema>[],
  parties: readonly Named[],
  ids: ReadonlyMap<string, string>,
): Relation[] {
  return relations.flatMap(({ partyId, toPartyId, cardId, ...said }) => {
    const party = parties[partyId - 1];
    if (!party) return [];
    const other = parties[(toPartyId ?? 0) - 1];
    if (other && toPartyId)
      return toPartyId === partyId
        ? []
        : [
            {
              ...said,
              partyId,
              party: party.name,
              toPartyId,
              toParty: other.name,
              cardId: "",
            },
          ];
    const card = ids.get(cardId ?? "");
    return card ? [{ ...said, partyId, party: party.name, cardId: card }] : [];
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
