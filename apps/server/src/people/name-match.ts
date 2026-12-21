import { distance } from "fastest-levenshtein";

export type MatchReason =
  | "sameName"
  | "wordOrder"
  | "initial"
  | "oneLetter"
  | "sameEmail"
  | "samePhone"
  | "sameSiren"
  | "sameAddress";

export type PartyKind = "person" | "company";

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
  "llc",
  "inc",
  "ltd",
  "gmbh",
  "ag",
  "bv",
  "srl",
  "plc",
]);

function wordsOf(value: string, kind: PartyKind): string[] {
  const words = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (kind !== "company") return words;
  const kept = words.filter((word) => !legalForms.has(word));
  return kept.length > 0 ? kept : words;
}

/**
 * Case, accents, punctuation, word order and company legal forms are ignored
 * when matching a party with a card's name or alias.
 */
export function normalizedPartyName(
  value: string,
  kind: PartyKind = "person",
): string {
  return [...wordsOf(value, kind)].sort().join(" ");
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

function initialsAllowed(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length === right.length) return true;
  if (left.length < 2 || right.length < 2) return false;
  // A hyphenated first name splits into several words ("Jean-Paul"): allow
  // an initial to stand for them when the surname still matches at the end.
  let shared = 0;
  while (
    shared < Math.min(left.length, right.length) &&
    left[left.length - 1 - shared] === right[right.length - 1 - shared]
  ) {
    shared += 1;
  }
  return shared > 0;
}

function scoreName(
  input: string,
  candidate: string,
  kind: PartyKind,
): MatchResult {
  const left = wordsOf(input, kind);
  const right = wordsOf(candidate, kind);
  if (left.length === 0 || right.length === 0) {
    return { score: 0, reasons: [] };
  }
  if (left.join(" ") === right.join(" ")) {
    return { score: 100, reasons: ["sameName"] };
  }
  if (
    normalizedPartyName(input, kind) === normalizedPartyName(candidate, kind)
  ) {
    return { score: 100, reasons: ["wordOrder"] };
  }
  const picked = bestPairs(left, right, initialsAllowed(left, right));
  const total = picked.reduce((sum, one) => sum + one.score, 0);
  const score = Math.round((total / Math.max(left.length, right.length)) * 100);
  const reasons = new Set<MatchReason>();
  for (const one of picked) {
    if (one.reason) reasons.add(one.reason);
  }
  return { score, reasons: [...reasons] };
}

/** SIREN numbers carry a Luhn check digit. */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

type ClueKind = "email" | "phone" | "siren" | "address";

function clueKind(key: string, value: string): [ClueKind, string] | null {
  const name = key
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  const trimmed = value.trim();
  // Only a real address counts: "inconnu" in an e-mail field is no clue.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return ["email", trimmed.toLowerCase()];
  }
  if (/tel|phone|portable|mobile|gsm/.test(name)) {
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 6) return null;
    // Drop the country prefix so "+33 6…" matches "06…".
    const phone = digits.length >= 9 ? digits.slice(-9) : digits;
    return ["phone", phone];
  }
  // A SIREN only from a field named so, and valid: a contract number is not.
  if (/siren|siret/.test(name)) {
    const digits = trimmed.replace(/\D/g, "");
    const siren = digits.slice(0, 9);
    const valid =
      (digits.length === 9 || digits.length === 14) &&
      !/^0+$/.test(siren) &&
      luhn(siren);
    return valid ? ["siren", siren] : null;
  }
  if (
    /adresse|address|domicile|siege|localisation|location|rue|street/.test(name)
  ) {
    const address = normalizedPartyName(trimmed, "company");
    return address === "" ? null : ["address", address];
  }
  return null;
}

function cluesOf(
  items: readonly { key: string; value: string }[],
): Record<ClueKind, Set<string>> {
  const clues: Record<ClueKind, Set<string>> = {
    email: new Set(),
    phone: new Set(),
    siren: new Set(),
    address: new Set(),
  };
  for (const item of items) {
    if (item.value.trim() === "") continue;
    const clue = clueKind(item.key, item.value);
    if (clue) clues[clue[0]].add(clue[1]);
  }
  return clues;
}

function shares(left: Set<string>, right: Set<string>): boolean {
  for (const value of left) {
    if (right.has(value)) return true;
  }
  return false;
}

/** Scores how likely a read name and its data belong to a known card. */
export function matchScore(
  input: MatchInput,
  candidate: MatchCandidate,
  kind: PartyKind = "person",
): MatchResult {
  let best: MatchResult = { score: 0, reasons: [] };
  for (const name of candidate.names) {
    const one = scoreName(input.name, name, kind);
    if (one.score > best.score) best = one;
  }
  const data = cluesOf(input.data);
  const facts = cluesOf(candidate.facts);
  const email = shares(data.email, facts.email);
  const siren = shares(data.siren, facts.siren);
  const phone = shares(data.phone, facts.phone);
  const address = shares(data.address, facts.address);
  // Two different valid SIRENs can never be the same company.
  if (data.siren.size > 0 && facts.siren.size > 0 && !siren) {
    return { score: 0, reasons: [] };
  }
  const reasons = [...best.reasons];
  let score = best.score;
  if (email) reasons.push("sameEmail");
  if (siren) reasons.push("sameSiren");
  if (phone) reasons.push("samePhone");
  if (address) reasons.push("sameAddress");
  // A near spelling alone never links by itself: two people can be one
  // letter apart. Only the same name, or a strong clue, reaches 90 (D-302).
  if (best.score < 100) score = Math.min(score, 89);
  if (siren) score = Math.max(score, 95);
  // A couple or an office may share an inbox: the names must agree too, up to
  // an initial or a spelling variant.
  else if (email) score = Math.max(score, best.score >= 85 ? 95 : 89);
  if (phone) score = Math.max(score, 75);
  if (address) score = Math.max(score, 60);
  return { score: Math.min(100, score), reasons };
}
