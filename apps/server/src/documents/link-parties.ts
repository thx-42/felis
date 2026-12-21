import type { DocumentParty } from "@felis/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { card, cardAlias, cardFact, personQuestion } from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import { fullerCardName } from "../people/card-fuller-name.ts";
import type { CardActor } from "../people/card-log.ts";
import { readerOf } from "../people/card-merge.ts";
import { askMatch } from "../people/card-questions.ts";
import type { CardRow } from "../people/card-rows.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { rejected } from "../people/fact-review.ts";
import { bestCandidate, decide } from "../people/identity-resolve.ts";
import { matchPayloadSchema, matchRejection } from "../people/match-answer.ts";
import { normalizedPartyName } from "../people/name-match.ts";
import { withoutHonorific } from "../people/name-parse.ts";
import { notePartyAbout } from "../people/party-about.ts";
import {
  addCardAlias,
  addPartyFacts,
  type CardMatch,
  createPartyCard,
} from "../people/party-card.ts";
import { expandParties, withCivility } from "../people/party-expand.ts";

import { groupHouseholds } from "./households.ts";
import { noteRelations, type Relation } from "./relations.ts";

export { normalizedPartyName };

type PartyCandidate = {
  row: CardRow;
  names: string[];
  facts: { key: string; value: string }[];
  pending: string[];
};

/** The names each card is currently being asked about. */
function pendingNames(db: Database, workspaceId: string) {
  const byCard = new Map<string, string[]>();
  const open = db
    .select({ cardId: personQuestion.cardId, payload: personQuestion.payload })
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        eq(personQuestion.kind, "match"),
        isNull(personQuestion.answer),
      ),
    )
    .all();
  for (const row of open) {
    const parsed = matchPayloadSchema.safeParse(row.payload);
    if (!row.cardId || !parsed.success) continue;
    const names = byCard.get(row.cardId) ?? [];
    names.push(parsed.data.party.name);
    byCard.set(row.cardId, names);
  }
  return byCard;
}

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
  const pending = pendingNames(db, workspaceId);
  return rows.map((row) => {
    const aliases = db
      .select({ name: cardAlias.name })
      .from(cardAlias)
      .where(and(eq(cardAlias.cardId, row.id), eq(cardAlias.confirmed, true)))
      .all();
    const facts = db
      .select({ key: cardFact.key, value: cardFact.value })
      .from(cardFact)
      .where(and(eq(cardFact.cardId, row.id), eq(cardFact.confirmed, true)))
      .all();
    return {
      row,
      names: [row.name, ...aliases.map((one) => one.name)],
      facts,
      pending: pending.get(row.id) ?? [],
    };
  });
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
  }
  fullerCardName(db, candidate.row, name);
  addPartyFacts(db, candidate.row, party.data, source);
}

type LinkState = {
  db: Database;
  path: string;
  document: StoredDocument;
  readerMemberId: string;
  library: string;
  candidates: PartyCandidate[];
  linked: CardMatch[];
  /** The card each party name of this document ended up on. */
  cardOfParty: Map<string, string>;
  at: Date;
};

/** The cards a name may be: those it was not refused for. */
function eligibleFor(state: LinkState, name: string) {
  return state.candidates
    .filter((c) => !rejected(state.db, c.row.id, matchRejection, name))
    .map((c) => ({
      ...c,
      kind:
        c.row.kind === "company" ? ("company" as const) : ("person" as const),
    }));
}

function noteLinked(
  state: LinkState,
  row: { id: string; name: string },
  party: string,
) {
  state.cardOfParty.set(party, row.id);
  if (!state.linked.some((one) => one.id === row.id)) {
    state.linked.push({ id: row.id, name: row.name });
  }
}

function linkParty(
  actor: CardActor,
  state: LinkState,
  party: DocumentParty,
): void {
  const { db, path, document } = state;
  const name =
    party.kind === "person" ? withoutHonorific(party.name) : party.name.trim();
  if (name === "") return;
  const linkAt = libraryThreshold(db, actor.workspaceId);
  const best = bestCandidate(name, party, eligibleFor(state, name), linkAt);
  const about = {
    name: document.name,
    path,
    addedBy: document.addedBy,
    at: state.at,
  };
  const decision = decide(best, linkAt, party.kind);
  if (best && decision === "link") {
    linkKnownCard(db, best.candidate, name, party, {
      name: document.name,
      path,
      at: state.at,
    });
    notePartyAbout(actor, best.candidate.row, party, about);
    noteLinked(state, best.candidate.row, party.name);
    return;
  }
  if (best && decision === "ask") {
    // Probably this card: a relation « same person » to it is no news.
    state.cardOfParty.set(party.name, best.candidate.row.id);
    askMatch(actor, best.candidate.row, {
      name,
      libraryKey: state.library,
      path,
      file: { name: document.name, addedBy: document.addedBy },
      party,
      reasons: best.reasons,
      confidence: best.score,
      compared: best,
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
  state.candidates.push({
    row,
    names: [row.name],
    // What this document said about them counts for the parties after them.
    facts: party.data.map(({ key, value }) => ({ key, value })),
    pending: [],
  });
  addPartyFacts(db, row, party.data, {
    name: document.name,
    path,
    at: state.at,
  });
  notePartyAbout(actor, row, party, about);
  noteLinked(state, row, party.name);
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
  relations?: Relation[];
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
      cardOfParty: new Map(),
      at,
    };
    for (const party of expandParties(parties))
      linkParty(actor, state, withCivility(party));
    groupHouseholds(
      actor,
      document.addedBy,
      state.candidates.map((c) => c.row),
      new Set(state.linked.map((c) => c.id)),
    );
    noteRelations(
      actor,
      document,
      (input.relations ?? []).filter(
        (r) =>
          parties.some((p) => p.name === r.party) &&
          state.cardOfParty.get(r.party) !== r.cardId,
      ),
    );
    const people = [
      ...new Set([...document.people, ...state.linked.map((one) => one.id)]),
    ];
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
