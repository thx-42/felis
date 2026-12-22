import type { DocumentParty } from "@felis/shared";
import { asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact } from "../db/schema.ts";
import { readerOf } from "./card-merge.ts";
import type { CardRow } from "./card-rows.ts";
import { type MatchReason, matchScore } from "./name-match.ts";

export type PartyCandidate = {
  row: CardRow;
  names: string[];
  facts: { key: string; value: string }[];
};

/** The cards a document added by `owner` may be linked to. */
export function partyCandidates(
  db: Database,
  workspaceId: string,
  owner: string | null,
): PartyCandidate[] {
  const rows = db
    .select()
    .from(card)
    .where(eq(card.workspaceId, workspaceId))
    .orderBy(asc(card.createdAt), asc(card.id))
    .all()
    .filter((row) => {
      const reader = readerOf(row);
      return reader === null || reader === owner;
    });
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const aliases = db
    .select({ cardId: cardAlias.cardId, name: cardAlias.name })
    .from(cardAlias)
    .where(inArray(cardAlias.cardId, ids))
    .all();
  const facts = db
    .select({
      cardId: cardFact.cardId,
      key: cardFact.key,
      value: cardFact.value,
    })
    .from(cardFact)
    .where(inArray(cardFact.cardId, ids))
    .all();
  const aliasesBy = new Map<string, string[]>();
  for (const alias of aliases) {
    const list = aliasesBy.get(alias.cardId);
    if (list) list.push(alias.name);
    else aliasesBy.set(alias.cardId, [alias.name]);
  }
  const factsBy = new Map<string, { key: string; value: string }[]>();
  for (const fact of facts) {
    const entry = { key: fact.key, value: fact.value };
    const list = factsBy.get(fact.cardId);
    if (list) list.push(entry);
    else factsBy.set(fact.cardId, [entry]);
  }
  return rows.map((row) => ({
    row,
    names: [row.name, ...(aliasesBy.get(row.id) ?? [])],
    facts: factsBy.get(row.id) ?? [],
  }));
}

export function bestCandidate(
  name: string,
  party: DocumentParty,
  candidates: readonly PartyCandidate[],
):
  | {
      candidate: PartyCandidate;
      score: number;
      reasons: MatchReason[];
    }
  | undefined {
  let best:
    | { candidate: PartyCandidate; score: number; reasons: MatchReason[] }
    | undefined;
  let runnerUp = 0;
  // A company is never a person's card, nor the other way round.
  const company = party.kind === "company";
  for (const candidate of candidates) {
    if ((candidate.row.kind === "company") !== company) continue;
    const result = matchScore(
      { name, data: party.data },
      { names: candidate.names, facts: candidate.facts },
      party.kind,
    );
    if (best === undefined || result.score > best.score) {
      runnerUp = best?.score ?? 0;
      best = { candidate, ...result };
    } else runnerUp = Math.max(runnerUp, result.score);
  }
  // Two cards as likely: none is linked alone, someone is asked (D-302).
  if (best && best.score >= 90 && runnerUp >= 90) {
    return { ...best, score: 89 };
  }
  return best;
}
