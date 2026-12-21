import { type Sex, sexOfName } from "./name-parse.ts";
import {
  type Clash,
  type NameReason,
  type NameScore,
  normalizedPartyName,
  scoreName,
} from "./name-score.ts";
import {
  type Comparison,
  compareProfile,
  frequencies,
  profileOf,
} from "./profile-match.ts";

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

type Field = { key: string; value: string };

function bestName(input: MatchInput, candidate: MatchCandidate): NameScore {
  const company = input.kind === "company";
  let best: NameScore | undefined;
  for (const name of candidate.names) {
    const one = scoreName(input.name, name, company);
    if (!best || one.score > best.score) best = one;
  }
  return best ?? { score: 0, reasons: [], clash: "none" };
}

type Flags = Record<
  "conflict" | "exact" | "registry" | "corroborated" | "phone" | "overlap",
  boolean
>;

/**
 * "M. DURAND" alone names a man of that family, not a given one: it joins a
 * card only when that card is a man of the family living at that address.
 */
function genericScore(score: number, shared: readonly string[]) {
  const same = shared.includes("sex") && shared.includes("address");
  return same ? Math.max(score, 90) : Math.min(score, 45);
}

function finalScore(input: {
  best: NameScore;
  evidence: Comparison;
  reasons: MatchReason[];
  flags: Flags;
}) {
  const { best, evidence, reasons, flags } = input;
  const { shared, different, similarity } = evidence;
  const { conflict, exact, registry, corroborated, phone, overlap } = flags;
  const { clash } = best;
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
  if (!registry) {
    // Two different people can share an address, a phone or a family name.
    if (different.includes("sex")) {
      reasons.push("differentSex");
      score = Math.min(score, 25);
    }
    if (clash === "hard") score = Math.min(score, 20);
    if (clash === "soft" && !shared.includes("birthDate"))
      score = Math.min(score, 40);
    if (best.generic) score = genericScore(score, shared);
  }
  return score;
}

export function matchScore(
  input: MatchInput,
  candidate: MatchCandidate,
  weights?: ReturnType<typeof frequencies>,
): MatchResult & Comparison & { clash: Clash } {
  const best = bestName(input, candidate);
  const person = input.kind !== "company";
  const facts = [
    ...candidate.facts,
    ...(person ? sexField(candidate.names, candidate.facts) : []),
  ];
  const profile = profileOf(facts);
  const evidence = compareProfile(
    [...input.data, ...(person ? sexField([input.name], input.data) : [])],
    profile,
    input.name.trim() && candidate.names.some((n) => n.trim())
      ? best
      : undefined,
    weights ?? frequencies([profile]),
  );
  const { shared, different, similarity } = evidence;
  const reasons: MatchReason[] = [...best.reasons];
  for (const [key, reason] of Object.entries(clueReasons))
    if (shared.includes(key)) reasons.push(reason);
  const clash = best.clash;
  if (different.includes("siren"))
    return { ...evidence, score: 0, reasons: ["differentSiren"], clash };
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
  const score = finalScore({
    best,
    evidence,
    reasons,
    flags: { conflict, exact, registry, corroborated, phone, overlap },
  });
  return { ...evidence, score, reasons, clash };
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
