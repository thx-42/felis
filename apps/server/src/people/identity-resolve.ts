import type { DocumentParty } from "@felis/shared";
import { clue } from "./identity-clue.ts";
import { type Field, statsOf } from "./identity-stats.ts";
import { type MatchCandidate, matchScore } from "./name-match.ts";

export type Resolvable = MatchCandidate & { kind: "person" | "company" };
export type Ranked<T extends Resolvable> = ReturnType<typeof matchScore> & {
  candidate: T;
};

/** A reading with only a family name is a man or a woman of that family. */
const exclusive = clue("exclusive", "person", 3.5);

/** Sharing these does not make two cards rivals for the same reading. */
const weakShared = new Set(["address", "sex", "sexGuess"]);

function rank<T extends Resolvable>(
  name: string,
  party: { kind: DocumentParty["kind"]; data: Field[] },
  eligible: readonly T[],
): Ranked<T>[] {
  const stats = statsOf(eligible);
  const input = { name, kind: party.kind, data: party.data };
  const all = eligible.map((candidate) => ({
    candidate,
    ...matchScore(input, candidate, stats),
  }));
  const [top] = [...all].sort((a, b) => b.logit - a.logit);
  // The only card of that family that may be this man or woman: it joins them.
  const rivals = all.filter(
    (other) =>
      other !== top &&
      other.shared.some((k) => top?.shared.includes(k) && !weakShared.has(k)) &&
      !other.different.includes("sex") &&
      !other.different.includes("sexGuess"),
  );
  const sexKnown = (one: typeof top) =>
    one?.shared.includes("sex") || one?.shared.includes("sexGuess");
  if (
    top?.generic &&
    sexKnown(top) &&
    !rivals.length &&
    !top.different.includes("address")
  )
    all[all.indexOf(top)] = {
      candidate: top.candidate,
      ...matchScore(input, top.candidate, stats, [exclusive]),
    };
  return all;
}

/**
 * The card a party most likely is, if any is likely enough to be worth a link
 * (`score >= linkAt`) or a question (score from 50).
 */
export function bestCandidate<T extends Resolvable>(
  name: string,
  party: { kind: DocumentParty["kind"]; data: Field[] },
  candidates: readonly T[],
  linkAt: number,
): Ranked<T> | undefined {
  const eligible = candidates.filter(
    (c) => (c.kind === "company") === (party.kind === "company"),
  );
  const ranked = rank(name, party, eligible)
    .filter((result) => result.score >= 50)
    .sort(
      (a, b) =>
        b.logit - a.logit ||
        (a.candidate.names[0] ?? "").localeCompare(b.candidate.names[0] ?? ""),
    );
  const [best, second] = ranked;
  if (!best) return;
  // Two cards almost as likely: a link would be a coin toss.
  if (second && best.logit - second.logit < 3) {
    best.score = Math.min(best.score, linkAt - 1);
    best.reasons.push("ambiguous");
  }
  return best;
}

export type Decision = "link" | "ask" | "new";

export function decide(
  best: Ranked<Resolvable> | undefined,
  linkAt: number,
  kind: DocumentParty["kind"],
): Decision {
  if (!best) return "new";
  if (best.score >= linkAt) return "link";
  const askable =
    kind === "person" ||
    best.shared.length > 0 ||
    best.reasons.includes("ambiguous");
  return askable ? "ask" : "new";
}
