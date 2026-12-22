import { compareFields } from "./field-compare.ts";
import { type Clue, clue } from "./identity-clue.ts";
import { combine } from "./identity-model.ts";
import { type Field, type Stats, statsOf } from "./identity-stats.ts";
import { normalizedPartyName } from "./name-company.ts";
import {
  generationOf,
  isProfessional,
  type Sex,
  sexOfName,
} from "./name-parse.ts";
import {
  type Clash,
  compareNames,
  type NameEvidence,
  type NameReason,
} from "./name-score.ts";
import { guessSexByGivenName } from "./name-sex.ts";
import { type Profile, profileOf } from "./profile-match.ts";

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

/** The sex a party shows: stated by a civility, else guessed from the first name. */
function showsSex(names: readonly string[]) {
  const stated = names.map(sexOfName).find((one) => one !== undefined);
  if (stated) return { sex: stated, stated: true };
  const guess = names.map(guessSexByGivenName).find((one) => one);
  return guess ? { sex: guess, stated: false } : undefined;
}

const adultAge = 18;

function isMinor(profile: Profile): boolean {
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - adultAge);
  return [...(profile.get("birthDate") ?? [])].some(
    (born) => new Date(born) > limit,
  );
}

/** « M. » and « Mme » are adults: a child's birth date cannot be theirs. */
function ageClues(
  input: string,
  names: readonly string[],
  mine: Profile,
  theirs: Profile,
  person: boolean,
): Clue[] {
  if (!person) return [];
  const addressedAsAdult = (list: readonly string[]) =>
    list.some((name) => sexOfName(name) !== undefined);
  const clash =
    (addressedAsAdult([input]) && isMinor(theirs)) ||
    (addressedAsAdult(names) && isMinor(mine));
  if (clash) return [clue("age", "person", -9, "disagree")];
  // A child's birth date facing a card with none: that card may well be a parent.
  return isMinor(mine) && !theirs.has("birthDate")
    ? [clue("age", "person", -5, "disagree")]
    : [];
}

/** « Jean DURAND (fils) » is not « Jean DURAND »: the same name can be a father and a son. */
function generationClues(
  input: string,
  names: readonly string[],
  person: boolean,
): Clue[] {
  if (!person) return [];
  const mine = generationOf(input);
  const theirs = names.map((name) => generationOf(name));
  // « père » facing a card without a mark is no contradiction: only the son is marked.
  const marked = (one: "son" | "father" | undefined, other: unknown) =>
    one === "son" || (one === "father" && other !== undefined);
  const clash =
    theirs.every((one) => one !== mine) &&
    (marked(mine, theirs.find(Boolean)) ||
      theirs.some((one) => marked(one, mine)));
  return clash ? [clue("age", "person", -10, "disagree")] : [];
}

/** « Dr Karim Rossi » and « M. Karim ROSSI » (a patient) are written as two roles: ask. */
function titleClues(
  input: string,
  names: readonly string[],
  person: boolean,
): Clue[] {
  if (!person) return [];
  const mine = isProfessional(input);
  const civil = (name: string) => sexOfName(name) !== undefined;
  const clash = mine
    ? names.every((name) => !isProfessional(name)) && names.some(civil)
    : names.every(isProfessional) && civil(input);
  return clash ? [clue("title", "person", -6, "disagree")] : [];
}

/** A first name that does not fit the other side's sex is a soft warning. */
function sexGuessClues(
  input: MatchInput,
  candidate: MatchCandidate,
  person: boolean,
): Clue[] {
  if (!person) return [];
  const mine = showsSex([input.name]);
  const theirs = showsSex(candidate.names);
  if (!mine || !theirs || (mine.stated && theirs.stated)) return [];
  return mine.sex === theirs.sex
    ? [clue("sexGuess", "person", 0.4)]
    : [clue("sexGuess", "person", -4, "disagree")];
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
  const all = candidate.names.map((name) =>
    compareNames(input.name, name, company, stats),
  );
  // A card known by another first name is not this one, whatever its shorter
  // spellings ("M. DELMAS") would let through.
  const clashing = all.find((one) =>
    one.clues.some((c) => c.field === "given" && c.bits <= -5),
  );
  if (clashing) return clashing;
  for (const one of all) {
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
    ...sexGuessClues(input, candidate, person),
    ...ageClues(input.name, candidate.names, mine, theirs, person),
    ...generationClues(input.name, candidate.names, person),
    ...titleClues(input.name, candidate.names, person),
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
