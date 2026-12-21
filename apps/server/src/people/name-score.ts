import { distance } from "fastest-levenshtein";
import jaroWinkler from "talisman/metrics/jaro-winkler.js";
import doubleMetaphone from "talisman/phonetics/double-metaphone.js";
import { type Clue, clue } from "./identity-clue.ts";
import { chance, type Stats } from "./identity-stats.ts";
import { parseName } from "./name-parse.ts";

export type NameReason =
  | "sameName"
  | "wordOrder"
  | "initial"
  | "oneLetter"
  | "partialName"
  | "differentWords";
/** Whether two names share some words and differ on others. */
export type Clash = "none" | "soft" | "hard";
export type NameEvidence = {
  clues: Clue[];
  reasons: NameReason[];
  clash: Clash;
  /** The input is a single word and the candidate has more. */
  generic: boolean;
};

const legalForms = new Set([
  "sa",
  "sas",
  "sasu",
  "sarl",
  "sarls",
  "eurl",
  "sci",
  "snc",
  "selarl",
  "sela",
  "sem",
  "scp",
  "scs",
  "sca",
  "gie",
]);

function companyWords(value: string): string[] {
  const words = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((word) => !legalForms.has(word));
  return kept.length > 0 ? kept : words;
}

/**
 * Case, accents, punctuation, word order and company legal forms are ignored
 * when matching a party with a card's name or alias.
 */
export function normalizedPartyName(value: string): string {
  return [...companyWords(value)].sort().join(" ");
}

function personWords(value: string): string[] {
  const words = parseName(value).people.flatMap((one) => one.words);
  const kept = words.filter((word) => !legalForms.has(word));
  return kept.length > 0 ? kept : words;
}

type Tier = "exact" | "variant" | "phonetic" | "typo" | "initial";
/** The chance a word is written this way when it is the same word. */
const written: Record<Exclude<Tier, "initial">, number> = {
  exact: 0.95,
  variant: 0.85,
  phonetic: 0.6,
  typo: 0.5,
};
/** Words that merely look alike are far more common than identical ones. */
const looseness: Record<Exclude<Tier, "initial">, number> = {
  exact: 1,
  variant: 1.5,
  phonetic: 6,
  typo: 4,
};
/** An initial agrees with a word by luck about one time in twelve. */
const initialBits = 1.3;

/** How a name sounds in writing: doubled letters and usual spellings collapse. */
function skeleton(word: string) {
  return word
    .replaceAll(/(.)\1+/gu, "$1")
    .replaceAll("ou", "u")
    .replaceAll("ee", "i")
    .replaceAll("ph", "f")
    .replaceAll("y", "i");
}

function tierOf(a: string, b: string, initials: boolean): Tier | undefined {
  if (a === b) return "exact";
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

type Pair = { i: number; j: number; tier: Tier; closeness: number };

const rank: Record<Tier, number> = {
  exact: 4,
  variant: 3,
  phonetic: 2,
  typo: 2,
  initial: 1,
};

function bestPairs(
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

const reasonOf: Record<Tier, NameReason> = {
  exact: "sameName",
  variant: "oneLetter",
  phonetic: "oneLetter",
  typo: "oneLetter",
  initial: "initial",
};
const full = (word: string | undefined) => (word?.length ?? 0) >= 2;
/** Two different words where the same word was expected. */
const clashBits = { family: -5, given: -8, unknown: -6.5 };

/** Words with no counterpart on the other side: a clash, or an extra word. */
function unmatchedClues(
  left: readonly string[],
  right: readonly string[],
  pairs: readonly Pair[],
  families: ReadonlySet<string>,
  hinted: boolean,
  clues: Clue[],
): number {
  const rest = (words: readonly string[], side: "i" | "j") =>
    words.filter(
      (word, index) =>
        full(word) && !pairs.some((pair) => pair[side] === index),
    );
  const lost = rest(left, "i");
  const gone = rest(right, "j");
  const clashing = Math.min(lost.length, gone.length);
  for (let n = 0; n < clashing; n += 1) {
    const kind =
      families.has(lost[n] ?? "") || families.has(gone[n] ?? "")
        ? "family"
        : hinted
          ? "given"
          : "unknown";
    clues.push(clue(kind, "person", clashBits[kind], "disagree"));
  }
  const extra = Math.max(lost.length, gone.length) - clashing;
  if (extra > 0)
    clues.push(clue("extra", "person", -Math.min(2, extra), "disagree"));
  return clashing;
}

function personClues(
  input: string,
  candidate: string,
  stats: Stats,
): NameEvidence {
  const a = parseName(input).people[0];
  const b = parseName(candidate).people[0];
  const left = personWords(input);
  const right = personWords(candidate);
  const none: NameEvidence = {
    clues: [],
    reasons: [],
    clash: "none",
    generic: false,
  };
  if (!a || !b || !left.length || !right.length) return none;
  const families = new Set([...a.family, ...b.family]);
  const hinted = families.size > 0;
  const lastLeft = left[left.length - 1];
  if (!hinted && left.length > 1 && right.length > 1 && lastLeft) {
    // "Given Family" convention when nothing says which word is the family.
    if (lastLeft === right[right.length - 1]) families.add(lastLeft);
  }
  const pairs = bestPairs(left, right, left.length === right.length);
  const generic = left.length === 1 && right.length > 1 && pairs.length === 1;
  const clues: Clue[] = [];
  const reasons = new Set<NameReason>();
  for (const pair of pairs) {
    const word = left[pair.i] ?? "";
    const other = right[pair.j] ?? "";
    reasons.add(reasonOf[pair.tier]);
    const family = families.has(word) || families.has(other);
    const level = family || (generic && !hinted) ? "household" : "person";
    const field = family ? "family" : "given";
    if (pair.tier === "initial") {
      clues.push(clue(field, level, initialBits));
      continue;
    }
    const seen = Math.max(stats.word(word), stats.word(other));
    const unrelated = chance(seen, stats.size, 1 / 500);
    const bits = Math.min(
      10,
      Math.log2(written[pair.tier] / (unrelated * looseness[pair.tier])),
    );
    clues.push(clue(field, level, Math.max(0.5, bits)));
  }
  reasons.delete("sameName");
  if (
    pairs.every((pair) => pair.tier === "exact") &&
    left.length === right.length
  )
    reasons.add("sameName");
  const clashing = unmatchedClues(left, right, pairs, families, hinted, clues);
  if (!reasons.size || left.length !== right.length) reasons.add("partialName");
  if (clashing) reasons.add("differentWords");
  const clash = clashing ? (pairs.length ? "soft" : "hard") : "none";
  return { clues, reasons: [...reasons], clash, generic };
}

function companyClues(input: string, candidate: string): NameEvidence {
  const left = companyWords(input);
  const right = companyWords(candidate);
  const none: NameEvidence = {
    clues: [],
    reasons: [],
    clash: "none",
    generic: false,
  };
  if (!left.length || !right.length) return none;
  if (normalizedPartyName(input) === normalizedPartyName(candidate))
    return {
      ...none,
      clues: [clue("name", "person", 9)],
      reasons: [left.join(" ") === right.join(" ") ? "sameName" : "wordOrder"],
    };
  const pairs = bestPairs(left, right, false);
  const share = pairs.length / Math.max(left.length, right.length);
  const bits = share >= 0.5 ? 9 * share - 3 : -2 * (1 - share);
  return {
    ...none,
    clues: [clue("name", "person", bits, bits >= 0 ? "agree" : "disagree")],
    reasons: pairs.length ? ["partialName"] : [],
  };
}

/** Everything two names say for or against being the same party. */
export function compareNames(
  input: string,
  candidate: string,
  company: boolean,
  stats: Stats,
): NameEvidence {
  return company
    ? companyClues(input, candidate)
    : personClues(input, candidate, stats);
}
