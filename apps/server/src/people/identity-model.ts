import type { Clue } from "./identity-clue.ts";

/** What the whole household may add, however many of its clues agree. */
export const householdCap = 4;
/** Person-level agreement needed before a link or a question makes sense. */
export const personFloor = 1;

export type Identity = {
  /** log2 odds that the two are the same person. */
  logit: number;
  probability: number;
  /** Bits of agreement that tell people of one household apart. */
  person: number;
  /** A fixed trait (birth, sex, registry number) or a word contradicts. */
  hard: boolean;
  /** Household clues alone: they never link and never ask. */
  householdOnly: boolean;
};

const hardFields = new Set([
  "sex",
  "birthDate",
  "siren",
  "nir",
  "family",
  "given",
]);

/**
 * Fellegi–Sunter: the prior odds that a party is one of `size` cards, plus the
 * log-likelihood ratio of every clue. Household clues share one capped
 * allowance, since an address, a landline and a family name are one fact.
 */
export function combine(clues: readonly Clue[], size: number): Identity {
  const prior = -Math.log2(Math.max(4, size));
  let person = 0;
  let against = 0;
  let household = 0;
  let householdAgainst = 0;
  let faint = 0;
  let hard = false;
  for (const one of clues) {
    if (one.level === "household") {
      if (one.bits >= 0) household += one.bits;
      else householdAgainst += one.bits;
      continue;
    }
    if (one.bits >= 0) {
      person += one.bits;
    } else if (one.bits > -1) faint += one.bits;
    else against += one.bits;
    if (one.bits <= -5 && hardFields.has(one.field)) hard = true;
  }
  const logit =
    prior +
    person +
    against +
    Math.max(-1.5, faint) +
    Math.min(householdCap, household) +
    Math.max(-3, householdAgainst);
  return {
    logit,
    probability: 1 / (1 + 2 ** -logit),
    person,
    hard,
    householdOnly: person < personFloor,
  };
}
