import { type Clue, clue } from "./identity-clue.ts";
import { chance, type Stats } from "./identity-stats.ts";
import { companyClues, legalForms } from "./name-company.ts";
import { splitGlued } from "./name-glue.ts";
import {
  bestPairs,
  initialBits,
  looseness,
  type Pair,
  type Tier,
  written,
} from "./name-pairs.ts";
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

function personWords(value: string): string[] {
  const words = parseName(value).people.flatMap((one) => one.words);
  const kept = words.filter((word) => !legalForms.has(word));
  return kept.length > 0 ? kept : words;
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

/**
 * The words that are family names: the all-caps ones, else by the
 * "Given Family" convention (the last word two names share). « Claire Delmas »
 * against « Mme DELMAS » shares the last word of the longer name as well.
 */
function familyWords(
  left: readonly string[],
  right: readonly string[],
  words: { left: readonly string[]; right: readonly string[] },
  only: Pair | undefined,
): Set<string> {
  const families = new Set([...left, ...right]);
  if (families.size > 0) return families;
  const last = words.left[words.left.length - 1];
  if (words.left.length > 1 && words.right.length > 1 && last) {
    if (last === words.right[words.right.length - 1]) families.add(last);
  }
  const single = words.left.length === 1 || words.right.length === 1;
  if (single && only) {
    const longer = words.left.length > 1 ? words.left : words.right;
    const at = words.left.length > 1 ? only.i : only.j;
    const word = longer[at];
    if (word && longer.length > 1 && at === longer.length - 1)
      families.add(word);
  }
  return families;
}

/** « jean pierre » (hyphenated) and « jean », « pierre » (spaced) are one word. */
function alignCompounds(left: string[], right: string[]): [string[], string[]] {
  const join = (words: string[], other: string[]) => {
    const out = [...words];
    for (const compound of other.filter((word) => word.includes(" "))) {
      const [first, second] = compound.split(" ");
      const at = out.findIndex(
        (word, i) => word === first && out[i + 1] === second,
      );
      if (at >= 0) out.splice(at, 2, compound);
    }
    return out;
  };
  return [join(left, right), join(right, left)];
}

/** Compounds and glued prefixes aligned on both sides before pairing the words. */
function alignWords(left: string[], right: string[]): [string[], string[]] {
  const [a, b] = alignCompounds(left, right);
  return [splitGlued(a, b), splitGlued(b, a)];
}

/** A full first name AND family name written alike is rarer than either alone. */
function promoteWholeName(clues: Clue[]) {
  const agrees = (field: string) =>
    clues.some((one) => one.field === field && one.outcome === "agree");
  if (!agrees("given") || !agrees("family")) return;
  for (const [at, one] of clues.entries())
    if (one.field === "family") clues[at] = { ...one, level: "person" };
}

function personClues(
  input: string,
  candidate: string,
  stats: Stats,
): NameEvidence {
  const a = parseName(input).people[0];
  const b = parseName(candidate).people[0];
  const [left, right] = alignWords(personWords(input), personWords(candidate));
  const none: NameEvidence = {
    clues: [],
    reasons: [],
    clash: "none",
    generic: false,
  };
  if (!a || !b || !left.length || !right.length) return none;
  const hinted = a.family.length + b.family.length > 0;
  const pairs = bestPairs(left, right, true);
  const generic =
    pairs.length === 1 &&
    ((left.length === 1 && right.length > 1) ||
      (right.length === 1 && left.length > 1));
  const families = familyWords(a.family, b.family, { left, right }, pairs[0]);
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
    // A kanji name holds family and given name in one word: it counts twice.
    const parts =
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)
        ? 2
        : 1;
    const bits = Math.min(
      10,
      parts *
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
  if (reasons.has("sameName")) promoteWholeName(clues);
  const clashing = unmatchedClues(left, right, pairs, families, hinted, clues);
  // A bare family name is not contradicted by the first name it lacks.
  if (generic) {
    const at = clues.findIndex((one) => one.field === "extra");
    if (at >= 0) clues.splice(at, 1);
  }
  if (!reasons.size || left.length !== right.length) reasons.add("partialName");
  if (clashing) reasons.add("differentWords");
  const clash = clashing ? (pairs.length ? "soft" : "hard") : "none";
  return { clues, reasons: [...reasons], clash, generic };
}

export function compareNames(
  input: string,
  candidate: string,
  company: boolean,
  stats: Stats,
  places?: ReadonlySet<string>,
): NameEvidence {
  return company
    ? companyClues(input, candidate, stats.size, places)
    : personClues(input, candidate, stats);
}
