import { distance } from "fastest-levenshtein";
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
export type NameScore = {
  score: number;
  reasons: NameReason[];
  clash: Clash;
  /** The input is a bare family name or one word, the candidate has more. */
  generic?: boolean;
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

type TokenScore = { score: number; reason?: NameReason };
/** A pair of words that may be the same word: equal, an initial or one typo. */
const compatible = 0.85;

function tokenScore(
  left: string,
  right: string,
  initials: boolean,
): TokenScore {
  if (left === right) return { score: 1, reason: "sameName" };
  if (initials) {
    const initial =
      (left.length === 1 && right.startsWith(left)) ||
      (right.length === 1 && left.startsWith(right));
    if (initial) return { score: 0.9, reason: "initial" };
  }
  const edits = distance(left, right);
  const longest = Math.max(left.length, right.length);
  if (edits === 1 && Math.min(left.length, right.length) >= 3) {
    return { score: 0.85, reason: "oneLetter" };
  }
  return { score: Math.max(0, 1 - edits / longest) };
}

type Pair = { i: number; j: number; result: TokenScore };

function bestPairs(
  left: readonly string[],
  right: readonly string[],
  initials: boolean,
): Pair[] {
  const pairs: Pair[] = [];
  for (const [i, a] of left.entries())
    for (const [j, b] of right.entries())
      pairs.push({ i, j, result: tokenScore(a, b, initials) });
  pairs.sort(
    (a, b) => b.result.score - a.result.score || a.i - b.i || a.j - b.j,
  );
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  const picked: Pair[] = [];
  for (const pair of pairs) {
    if (usedLeft.has(pair.i) || usedRight.has(pair.j)) continue;
    if (pair.result.score < compatible) continue;
    usedLeft.add(pair.i);
    usedRight.add(pair.j);
    picked.push(pair);
  }
  return picked;
}

const full = (word: string | undefined) => (word?.length ?? 0) >= 2;

/**
 * How alike two names are. Persons lose their civility first; words that
 * match on neither side are a clash: another given name or another family name.
 */
export function scoreName(
  input: string,
  candidate: string,
  company: boolean,
): NameScore {
  const left = company ? companyWords(input) : wordsOfPerson(input);
  const right = company ? companyWords(candidate) : wordsOfPerson(candidate);
  if (left.length === 0 || right.length === 0) {
    return { score: 0, reasons: [], clash: "none" };
  }
  if (left.join(" ") === right.join(" ")) {
    return { score: 100, reasons: ["sameName"], clash: "none" };
  }
  if ([...left].sort().join(" ") === [...right].sort().join(" ")) {
    return { score: 100, reasons: ["wordOrder"], clash: "none" };
  }
  const picked = bestPairs(left, right, left.length === right.length);
  const total = picked.reduce((sum, one) => sum + one.result.score, 0);
  let score = Math.round((total / Math.max(left.length, right.length)) * 100);
  const reasons = new Set<NameReason>();
  for (const one of picked)
    if (one.result.reason) reasons.add(one.result.reason);
  reasons.delete("sameName");
  if (!reasons.size || left.length !== right.length) reasons.add("partialName");
  const kept = (words: readonly string[], side: "i" | "j") =>
    words.filter(
      (word, index) =>
        full(word) && !picked.some((pair) => pair[side] === index),
    );
  const differ = kept(left, "i").length > 0 && kept(right, "j").length > 0;
  const generic = !company && !differ && left.length === 1 && right.length > 1;
  if (company || !differ)
    return {
      score,
      reasons: [...reasons],
      clash: "none",
      ...(generic ? { generic } : {}),
    };
  const clash = picked.length ? "soft" : "hard";
  reasons.add("differentWords");
  score = Math.min(score, clash === "soft" ? 40 : 15);
  return { score, reasons: [...reasons], clash };
}

function wordsOfPerson(value: string): string[] {
  const words = parseName(value).people.flatMap((one) => one.words);
  const kept = words.filter((word) => !legalForms.has(word));
  return kept.length > 0 ? kept : words;
}
