import type { DocumentParty } from "@felis/shared";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import type { CardActor } from "../people/card-log.ts";
import { askMatch } from "../people/card-questions.ts";
import {
  bestCandidate,
  type PartyCandidate,
  partyCandidates,
} from "../people/party-candidates.ts";
import {
  addCardAlias,
  addPartyFacts,
  type CardMatch,
  createPartyCard,
} from "../people/party-card.ts";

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
  // Company names share many words (« Mairie de… »): only a tie or a spelling
  // almost equal is worth a question; two people's names, much sooner.
  if (best && best.score >= (party.kind === "company" ? 89 : 50)) {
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
