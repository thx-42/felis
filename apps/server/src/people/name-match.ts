import { compareFields } from "./field-compare.ts";
import type { Clue } from "./identity-clue.ts";
import { combine } from "./identity-model.ts";
import { type Field, type Stats, statsOf } from "./identity-stats.ts";
import { type Sex, sexOfName } from "./name-parse.ts";
import {
  type Clash,
  compareNames,
  type NameEvidence,
  type NameReason,
  normalizedPartyName,
} from "./name-score.ts";
import { profileOf } from "./profile-match.ts";

export { normalizedPartyName };

export type MatchReason =
  | NameReason
  | "differentSex"
  | "birthDate"
  | "birthPlace"
  | "city"
  | "sex"
  | "school"
  | "employer"
  | "conflict"
  | "sameEmail"
  | "samePhone"
  | "sameSiren"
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
  kind?: "person" | "company";
  data: { key: string; value: string }[];
};

export type MatchResult = { score: number; reasons: MatchReason[] };
export type { Clash };

const sexValue = (sex: Sex) => (sex === "m" ? "homme" : "femme");

/** The sex a name states by its civility, as a profile field. */
function sexField(names: readonly string[], data: readonly Field[]) {
  if (data.some(({ key }) => /^(?:sexe?|sex|sexo|geschlecht)$/iu.test(key)))
    return [];
  const sex = names.map(sexOfName).find((one) => one !== undefined);
  return sex ? [{ key: "Sexe", value: sexValue(sex) }] : [];
}

/** What a comparison tells, in the shape the questions and links use. */
export type Comparison = {
  /** The chance, in percent, that both are the same one. */
  similarity: number;
  /** How the percent came about, in bits. */
  calculation: string;
  shared: string[];
  direct: number;
  different: string[];
  unique: string[];
  clues: Clue[];
  logit: number;
  /** Household clues only: never enough to link or to ask. */
  householdOnly: boolean;
};

function bestName(
  input: MatchInput,
  candidate: MatchCandidate,
  stats: Stats,
): NameEvidence {
  const company = input.kind === "company";
  let best: NameEvidence | undefined;
  let top = Number.NEGATIVE_INFINITY;
  for (const name of candidate.names) {
    const one = compareNames(input.name, name, company, stats);
    const bits = one.clues.reduce((sum, c) => sum + c.bits, 0);
    if (!best || bits > top) {
      best = one;
      top = bits;
    }
  }
  return best ?? { clues: [], reasons: [], clash: "none", generic: false };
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

export type Matched = MatchResult &
  Comparison & { clash: Clash; generic: boolean };

/** How likely two parties are the same one, with the clues behind it. */
export function matchScore(
  input: MatchInput,
  candidate: MatchCandidate,
  stats: Stats = statsOf([candidate]),
  extra: readonly Clue[] = [],
): Matched {
  const person = input.kind !== "company";
  const name = bestName(input, candidate, stats);
  const mine = profileOf([
    ...input.data,
    ...(person ? sexField([input.name], input.data) : []),
  ]);
  const theirs = profileOf([
    ...candidate.facts,
    ...(person ? sexField(candidate.names, candidate.facts) : []),
  ]);
  const clues = [
    ...name.clues,
    ...compareFields(mine, theirs, stats),
    ...extra,
  ];
  const identity = combine(clues, stats.size);
  const reasons: MatchReason[] = [...name.reasons];
  for (const one of clues) {
    const reason = clueReasons[one.field];
    if (one.outcome === "agree" && reason) reasons.push(reason);
    if (one.outcome === "disagree" && one.bits <= -5) {
      if (one.field === "siren") reasons.push("differentSiren");
      else if (one.field === "sex") reasons.push("differentSex");
      else if (!["family", "given", "unknown"].includes(one.field))
        reasons.push("conflict");
    }
  }
  const percent = Math.round(identity.probability * 100);
  const score = identity.householdOnly ? Math.min(49, percent) : percent;
  if (score >= 50 && score < 100 && !reasons.includes("conflict"))
    reasons.push("missingProof");
  const agree = clues.filter((c) => c.outcome === "agree");
  return {
    score,
    reasons: [...new Set(reasons)],
    clash: name.clash,
    generic: name.generic,
    similarity: percent,
    calculation: `${identity.logit >= 0 ? "+" : ""}${identity.logit.toFixed(1)} bits`,
    shared: agree.map((c) => c.field),
    direct: agree.length,
    different: clues
      .filter((c) => c.outcome === "disagree")
      .map((c) => c.field),
    unique: agree
      .filter((c) => c.level === "person" && c.bits >= 4)
      .map((c) => c.field),
    clues,
    logit: identity.logit,
    householdOnly: identity.householdOnly,
  };
}
