import type { DocumentParty } from "@felis/shared";
import { sameAddress } from "./field-compare.ts";
import type { Resolvable } from "./identity-resolve.ts";
import type { Field } from "./identity-stats.ts";
import { sexOfName } from "./name-parse.ts";
import { profileOf } from "./profile-match.ts";
import { familyOf, sameFullName } from "./same-name.ts";

export function sameHome(
  left: readonly Field[],
  right: readonly Field[],
): boolean {
  const addresses = (fields: readonly Field[]) => [
    ...(profileOf(fields).get("address") ?? []),
  ];
  const there = addresses(right);
  return addresses(left).some((a) => there.some((b) => sameAddress(a, b)));
}

/**
 * A family moves: « M. Paul X » and « Mme Anne X » at a new address are the
 * couple known elsewhere. Two full names of one known household, written here
 * at one same address, tell who both are; one of them alone tells nothing (a
 * father and his son may share a name). Gives each such name its card.
 */
export function companions<T extends Resolvable>(
  parties: readonly Pick<DocumentParty, "name" | "kind" | "data">[],
  candidates: readonly T[],
): Map<string, T> {
  const known = parties.flatMap((party) => {
    if (party.kind !== "person") return [];
    const cards = candidates.filter(
      (one) =>
        one.kind === "person" &&
        one.names.some((name) => sameFullName(name, party.name)) &&
        // « Claire X » among the children is not « Mme Claire X », their aunt.
        (sexOfName(party.name) !== undefined ||
          one.names.every((name) => sexOfName(name) === undefined)),
    );
    const [card] = cards;
    return card && cards.length === 1 ? [{ party, card }] : [];
  });
  // « Mme Marie X », unknown to that household or known in another one, says
  // these are other people with the same names.
  const stranger = (one: (typeof known)[number]) =>
    parties.some(
      (party) =>
        sexOfName(party.name) !== undefined &&
        familyOf(party.name) === familyOf(one.party.name) &&
        !known.some(
          (member) =>
            member.party === party &&
            (member.card === one.card ||
              sameHome(member.card.facts, one.card.facts)),
        ) &&
        sameHome(party.data, one.party.data),
    );
  const found = new Map<string, T>();
  for (const [at, one] of known.entries())
    for (const other of known.slice(at + 1)) {
      if (
        one.card === other.card ||
        !sameHome(one.party.data, other.party.data) ||
        !sameHome(one.card.facts, other.card.facts) ||
        stranger(one)
      )
        continue;
      found.set(one.party.name, one.card);
      found.set(other.party.name, other.card);
    }
  return found;
}
