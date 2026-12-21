import type { DocumentParty } from "@felis/shared";
import { asc, eq, inArray } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact } from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import type { CardActor } from "../people/card-log.ts";
import { readerOf } from "../people/card-merge.ts";
import { askMatch } from "../people/card-questions.ts";
import type { CardRow } from "../people/card-rows.ts";
import {
  type MatchReason,
  matchScore,
  normalizedPartyName,
} from "../people/name-match.ts";
import {
  addCardAlias,
  addPartyFacts,
  type CardMatch,
  createPartyCard,
} from "../people/party-card.ts";

export { normalizedPartyName };

type PartyCandidate = {
  row: CardRow;
  names: string[];
  facts: { key: string; value: string }[];
};

function partyCandidates(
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

function bestCandidate(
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

function linkKnownCard(
  db: Database,
  candidate: PartyCandidate,
  name: string,
  party: DocumentParty,
  source: { name: string; path: string; at: Date },
): void {
  if (!candidate.names.includes(name)) {
    addCardAlias(db, candidate.row.id, name, false);
    candidate.names.push(name);
  }
  addPartyFacts(db, candidate.row.id, party.data, source);
  for (const item of party.data) {
    const known = candidate.facts.some(
      (fact) => fact.key === item.key && fact.value === item.value,
    );
    if (!known) candidate.facts.push({ key: item.key, value: item.value });
  }
}

type LinkState = {
  db: Database;
  path: string;
  document: StoredDocument;
  readerMemberId: string;
  library: string;
  candidates: PartyCandidate[];
  linked: CardMatch[];
  at: Date;
};

function linkParty(
  actor: CardActor,
  state: LinkState,
  party: DocumentParty,
): void {
  const { db, path, document } = state;
  const name = party.name.trim();
  if (name === "") return;
  const best = bestCandidate(name, party, state.candidates);
  if (best && best.score >= 90) {
    linkKnownCard(db, best.candidate, name, party, {
      name: document.name,
      path,
      at: state.at,
    });
    const match = {
      id: best.candidate.row.id,
      name: best.candidate.row.name,
    };
    if (!state.linked.some((one) => one.id === match.id)) {
      state.linked.push(match);
    }
    return;
  }
  if (best && best.score >= 50) {
    askMatch(actor, best.candidate.row, {
      name,
      libraryKey: state.library,
      path,
      file: { name: document.name, addedBy: document.addedBy },
      party,
      reasons: best.reasons,
    });
    return;
  }
  const row = createPartyCard(db, actor, party, {
    name,
    owner: document.addedBy,
    originDocPath: path,
    readerMemberId: state.readerMemberId,
    at: state.at,
  });
  const match = { id: row.id, name: row.name };
  state.candidates.push({
    row,
    names: [row.name],
    facts: party.data.map((item) => ({
      key: item.key,
      value: item.value,
    })),
  });
  addPartyFacts(db, match.id, party.data, {
    name: document.name,
    path,
    at: state.at,
  });
  if (!state.linked.some((one) => one.id === match.id)) {
    state.linked.push(match);
  }
}

export type LinkedDocument = {
  people: string[];
  names: string[];
};

/** Links a read document's parties to cards, creating provisional ones. */
export function linkDocumentParties(input: {
  db: Database;
  target: LibraryTarget;
  path: string;
  document: StoredDocument;
  parties: readonly DocumentParty[];
  readerMemberId: string;
  masker: Masker;
}): LinkedDocument {
  const { db, target, path, document, parties, readerMemberId } = input;
  // A personal library is its owner's alone, and admins read every card: its
  // documents never feed workspace cards (D-301).
  if (typeof target !== "string" && target.kind === "agent") {
    return { people: [...document.people], names: [] };
  }
  const workspaceId = workspaceOfLibrary(db, target);
  const at = new Date();
  return db.transaction(() => {
    const actor: CardActor = {
      db,
      workspaceId,
      memberId: readerMemberId,
      masker: input.masker,
    };
    const state: LinkState = {
      db,
      path,
      document,
      readerMemberId,
      library: libraryKey(target),
      candidates: partyCandidates(db, workspaceId, document.addedBy),
      linked: [],
      at,
    };
    for (const party of parties) linkParty(actor, state, party);
    const people = [...document.people];
    for (const one of state.linked) {
      if (!people.includes(one.id)) people.push(one.id);
    }
    const names = state.linked.map((one) => one.name);
    // The log says what the document says, not which card it matched: a
    // matched card's own name may be one the uploader cannot see.
    const said = parties.map((party) => party.name.trim()).filter(Boolean);
    recordChange(db, input.masker, {
      workspaceId,
      kind: "library",
      objectType: "document",
      objectId: path,
      summaryKey: "documentClassified",
      summaryParams: { name: document.name, people: said.join(", ") },
      after: { parties: said },
      agentMemberId: readerMemberId,
      forMemberId: null,
      allowedBy: { type: "rule" },
    });
    return { people, names };
  });
}
