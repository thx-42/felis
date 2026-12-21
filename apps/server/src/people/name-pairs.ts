import { distance } from "fastest-levenshtein";
import jaroWinkler from "talisman/metrics/jaro-winkler.js";
import doubleMetaphone from "talisman/phonetics/double-metaphone.js";
import { sameAcrossScripts } from "./name-script.ts";

export type Tier = "exact" | "variant" | "phonetic" | "typo" | "initial";
/** The chance a word is written this way when it is the same word. */
export const written: Record<Exclude<Tier, "initial">, number> = {
  exact: 0.95,
  variant: 0.85,
  phonetic: 0.6,
  typo: 0.5,
};
/** Words that merely look alike are far more common than identical ones. */
export const looseness: Record<Exclude<Tier, "initial">, number> = {
  exact: 1,
  variant: 1.5,
  phonetic: 6,
  typo: 4,
};
/** An initial agrees with a word by luck about one time in twelve. */
export const initialBits = 1.3;

/** How a name sounds in writing: doubled letters and usual spellings collapse. */
function skeleton(word: string) {
  return word
    .replaceAll(/(.)\1+/gu, "$1")
    .replaceAll("ou", "u")
    .replaceAll("ue", "u")
    .replaceAll("oe", "o")
    .replaceAll("ae", "a")
    .replaceAll("ee", "i")
    .replaceAll("ph", "f")
    .replaceAll("y", "i");
}

// First names written several ways across alphabets and languages: one person.
const spellings = [
  ["mohamed", "mohammed", "muhammad", "mohammad", "mohamad", "muhammed"],
  ["youssef", "yusuf", "youssouf", "yousef", "yussef"],
  ["aleksandr", "alexandre", "alexander", "alexandr", "oleksandr", "alex"],
  ["luca", "luka"],
  ["ahmed", "ahmad", "ahmet"],
  ["omar", "umar", "oumar"],
  ["ali", "aly"],
  ["fatima", "fatma", "fatema"],
  ["ibrahim", "brahim"],
  ["mustafa", "moustapha", "mostafa", "mustapha"],
  ["bernard", "bernie"],
  ["theo", "theophile", "theodore"],
  ["robert", "bob", "bobby"],
  ["william", "bill", "will", "guillaume"],
  ["elisabeth", "elizabeth", "liz", "lisa", "betty"],
  ["james", "jim", "jimmy"],
  ["thomas", "tom", "tommy"],
  ["christophe", "christopher", "chris"],
  ["nicolas", "nico"],
  ["jonathan", "jon"],
];
const spellingOf = new Map(
  spellings.flatMap((group) => group.map((word) => [word, group[0]] as const)),
);

function tierOf(a: string, b: string, initials: boolean): Tier | undefined {
  if (a === b) return "exact";
  if (sameAcrossScripts(a, b)) return "phonetic";
  const group = spellingOf.get(a);
  if (group && group === spellingOf.get(b)) return "variant";
  if (a.length >= 3 && skeleton(a) === skeleton(b)) return "variant";
  if (initials) {
    const initial =
      (a.length === 1 && b.startsWith(a)) ||
      (b.length === 1 && a.startsWith(b));
    if (initial) return "initial";
  }
  const shortest = Math.min(a.length, b.length);
  if (shortest >= 3 && distance(a, b) === 1) return "typo";
  if (shortest < 4) return undefined;
  const close = jaroWinkler(a, b);
  if (close >= 0.92) return "typo";
  const [first] = doubleMetaphone(a);
  if (close >= 0.8 && first && first === doubleMetaphone(b)[0])
    return "phonetic";
  return undefined;
}

export type Pair = { i: number; j: number; tier: Tier; closeness: number };

const rank: Record<Tier, number> = {
  exact: 4,
  variant: 3,
  phonetic: 2,
  typo: 2,
  initial: 1,
};

export function bestPairs(
  left: readonly string[],
  right: readonly string[],
  initials: boolean,
): Pair[] {
  const pairs: Pair[] = [];
  for (const [i, a] of left.entries())
    for (const [j, b] of right.entries()) {
      const tier = tierOf(a, b, initials);
      if (tier) pairs.push({ i, j, tier, closeness: jaroWinkler(a, b) });
    }
  pairs.sort(
    (a, b) =>
      rank[b.tier] - rank[a.tier] ||
      b.closeness - a.closeness ||
      a.i - b.i ||
      a.j - b.j,
  );
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  return pairs.filter((pair) => {
    if (usedLeft.has(pair.i) || usedRight.has(pair.j)) return false;
    usedLeft.add(pair.i);
    usedRight.add(pair.j);
    return true;
  });
}
