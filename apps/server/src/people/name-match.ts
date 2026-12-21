import { distance } from "fastest-levenshtein";
import {
  type Comparison,
  compareProfile,
  frequencies,
  profileOf,
} from "./profile-match.ts";

export type MatchReason =
  | "birthDate"
  | "birthPlace"
  | "city"
  | "sex"
  | "school"
  | "employer"
  | "conflict"
  | "sameName"
  | "wordOrder"
  | "initial"
  | "oneLetter"
  | "sameEmail"
  | "samePhone"
  | "sameSiren"
  | "partialName"
  | "ambiguous"
  | "differentSiren"
  | "missingProof"
  | "sameAddress";

export type MatchCandidate = {
  names: string[];
  facts: { key: string; value: string }[];
};

export type MatchInput = {
  name: string;
  data: { key: string; value: string }[];
};

export type MatchResult = { score: number; reasons: MatchReason[] };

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

function wordsOf(value: string): string[] {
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
  return [...wordsOf(value)].sort().join(" ");
}

type TokenScore = { score: number; reason?: MatchReason };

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

function bestPairs(
  left: readonly string[],
  right: readonly string[],
  initials: boolean,
): TokenScore[] {
  const pairs: { i: number; j: number; result: TokenScore }[] = [];
  for (let i = 0; i < left.length; i += 1) {
    for (let j = 0; j < right.length; j += 1) {
      const a = left[i];
      const b = right[j];
      if (a === undefined || b === undefined) continue;
      pairs.push({ i, j, result: tokenScore(a, b, initials) });
    }
  }
  pairs.sort(
    (a, b) => b.result.score - a.result.score || a.i - b.i || a.j - b.j,
  );
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();
  const picked: TokenScore[] = [];
  for (const pair of pairs) {
    if (usedLeft.has(pair.i) || usedRight.has(pair.j)) continue;
    if (pair.result.score <= 0) continue;
    usedLeft.add(pair.i);
    usedRight.add(pair.j);
    picked.push(pair.result);
  }
  return picked;
}

function scoreName(input: string, candidate: string): MatchResult {
  const left = wordsOf(input);
  const right = wordsOf(candidate);
  if (left.length === 0 || right.length === 0) {
    return { score: 0, reasons: [] };
  }
  if (left.join(" ") === right.join(" ")) {
    return { score: 100, reasons: ["sameName"] };
  }
  if (normalizedPartyName(input) === normalizedPartyName(candidate)) {
    return { score: 100, reasons: ["wordOrder"] };
  }
  const picked = bestPairs(left, right, left.length === right.length);
  const total = picked.reduce((sum, one) => sum + one.score, 0);
  const score = Math.round((total / Math.max(left.length, right.length)) * 100);
  const reasons = new Set<MatchReason>();
  for (const one of picked) {
    if (one.reason) reasons.add(one.reason);
  }
  reasons.delete("sameName");
  if (!reasons.size || left.length !== right.length) reasons.add("partialName");
  return { score, reasons: [...reasons] };
}

export function matchScore(
  input: MatchInput,
  candidate: MatchCandidate,
  weights?: ReturnType<typeof frequencies>,
): MatchResult & Comparison {
  let best: MatchResult = { score: 0, reasons: [] };
  for (const name of candidate.names) {
    const one = scoreName(input.name, name);
    if (one.score > best.score) best = one;
  }
  const profile = profileOf(candidate.facts);
  const evidence = compareProfile(
    input.data,
    profile,
    input.name.trim() && candidate.names.some((n) => n.trim())
      ? best
      : undefined,
    weights ?? frequencies([profile]),
  );
  const { shared, different, similarity } = evidence;
  const reasons = [...best.reasons];
  for (const [key, reason] of Object.entries(clueReasons))
    if (shared.includes(key)) reasons.push(reason);
  if (different.includes("siren"))
    return { ...evidence, score: 0, reasons: ["differentSiren"] };
  const conflict = different.some((k) =>
    ["birthDate", "birthPlace", "sex"].includes(k),
  );
  const exact = best.score === 100;
  const registry = evidence.unique.includes("siren");
  const corroborated = evidence.unique.includes("email") && best.score >= 80;
  const phone =
    evidence.unique.includes("phone") &&
    shared.includes("address") &&
    best.score >= 80 &&
    !reasons.includes("initial");
  const overlap =
    evidence.direct >= 3 &&
    different.length === 0 &&
    evidence.unique.length >= 2 &&
    best.score >= 80 &&
    similarity >= 80;
  let score = Math.max(best.score, shared.length >= 2 ? similarity : 0);
  if (!exact && !registry && !corroborated && !phone && !overlap)
    score = Math.min(89, score);
  if (evidence.unique.includes("address")) score = Math.max(60, score);
  if (evidence.unique.includes("phone") || evidence.unique.includes("email"))
    score = Math.max(75, score);
  if (phone || overlap) score = 95;
  if (registry || corroborated) score = 100;
  if (!registry && different.length && similarity < 80 && !exact)
    score = Math.min(score, 89);
  if (conflict) {
    reasons.push("conflict");
    score = Math.min(score, 79);
  } else if (score >= 50 && score < 90) reasons.push("missingProof");
  return { ...evidence, score, reasons };
}
const clueReasons: Record<string, MatchReason> = {
  email: "sameEmail",
  phone: "samePhone",
  address: "sameAddress",
  siren: "sameSiren",
  city: "city",
  birthDate: "birthDate",
  birthPlace: "birthPlace",
  sex: "sex",
  employer: "employer",
  school: "school",
};
