import type { DocumentParty } from "@felis/shared";
import { sql } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import { type LibraryTarget, libraryKey } from "../library/note-file.ts";
import type { CardActor } from "../people/card-log.ts";
import { companions } from "../people/companions.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { refusals } from "../people/fact-review.ts";
import {
  hasIdentifier,
  isFirstNameOnly,
  relativeCalled,
} from "../people/first-name.ts";
import { bestCandidate, decide } from "../people/identity-resolve.ts";
import { statsOf } from "../people/identity-stats.ts";
import { withdrawMatches } from "../people/match-merge.ts";
import { matchRejection } from "../people/match-payload.ts";
import { withoutHonorific } from "../people/name-parse.ts";
import { ensureNamedMembers } from "../people/named-members.ts";
import {
  expandParties,
  withCivility,
  withoutKinship,
} from "../people/party-expand.ts";
import { groupHouseholds } from "./households.ts";
import {
  askAbout,
  createCard,
  eligible,
  eligibleFor,
  type LinkState,
  linkTo,
  type Reading,
} from "./link-parties-cards.ts";
import { partyCandidates } from "./party-candidates.ts";
import { noteRelations, type Relation } from "./relations.ts";

/**
 * A first name alone names nobody: it joins a relative the document points to,
 * or stays a word of the document, without a card or a question.
 */
function linkFirstName(
  actor: CardActor,
  state: LinkState,
  reading: Reading,
  linkAt: number,
): void {
  const cards = eligibleFor(state, reading.party, reading.name);
  const found = relativeCalled(
    { ...reading.party, name: reading.name },
    cards,
    {
      named: cards.filter((one) => state.inFull.has(one.row.id)),
      linked: cards.filter((one) =>
        state.linked.some(
          ({ id }) => id === one.row.id && state.inFull.has(id),
        ),
      ),
      firstNames: state.firstNames,
    },
    statsOf(cards),
  );
  if (!found) return;
  const { card, compared, sure } = found;
  if (sure) linkTo(actor, state, reading, card);
  else {
    const score = Math.min(linkAt - 1, Math.max(50, compared.score));
    askAbout(actor, state, reading, { ...compared, score }, card);
  }
}

function linkParty(
  actor: CardActor,
  state: LinkState,
  party: DocumentParty,
): void {
  const { db } = state;
  const name =
    party.kind === "person" ? withoutHonorific(party.name) : party.name.trim();
  if (name === "") return;
  const reading = { party, name };
  const linkAt = libraryThreshold(db, actor.workspaceId);
  const cards = eligibleFor(state, party, name);
  const best = bestCandidate(name, party, cards, linkAt);
  const decision = decide(best, linkAt, party.kind);
  if (
    isFirstNameOnly(party) &&
    (decision !== "link" || !hasIdentifier(party))
  ) {
    const before = state.currentCards.size;
    linkFirstName(actor, state, reading, linkAt);
    if (state.currentCards.size > before || !hasIdentifier(party)) return;
  }
  if (best && decision === "link")
    linkTo(actor, state, reading, best.candidate);
  else if (best && decision === "ask")
    askAbout(actor, state, reading, best, best.candidate);
  else createCard(actor, state, reading);
}

export type LinkedDocument = {
  people: string[];
  names: string[];
};

/** Links every party, full names first: they tell who a lone first name is. */
function linkCards(
  actor: CardActor,
  state: LinkState,
  parties: readonly DocumentParty[],
): { cards: Set<string>[]; sure: Set<string>[] } {
  const people = withoutKinship(
    parties,
    state.candidates.flatMap((one) => one.names),
  ).map((one) => expandParties([one]).map(withCivility));
  const all = people.flat();
  state.firstNames = all.filter(isFirstNameOnly).map((one) => one.name);
  state.companions = companions(all, state.candidates.map(eligible));
  const cards = people.map(() => new Set<string>());
  const asked = people.map(() => new Set<string>());
  for (const alone of [false, true]) {
    state.inFull = new Set(cards.flatMap((ids) => [...ids]));
    for (const [index, group] of people.entries()) {
      state.currentCards = cards[index] ?? new Set();
      state.asked = asked[index] ?? new Set();
      for (const party of group)
        if (isFirstNameOnly(party) === alone) linkParty(actor, state, party);
    }
  }
  return {
    cards,
    sure: cards.map((ids, at) => ids.difference(asked[at] ?? ids)),
  };
}

function newState(
  input: Pick<LinkState, "db" | "path" | "document" | "readerMemberId">,
  start: Pick<LinkState, "candidates" | "refused" | "library" | "at">,
): LinkState {
  const { db, path, document, readerMemberId } = input;
  return {
    ...start,
    db,
    path,
    document,
    readerMemberId,
    linked: [],
    currentCards: new Set(),
    asked: new Set(),
    inFull: new Set(),
    companions: new Map(),
    firstNames: [],
    said: new Map(),
  };
}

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
  return db.transaction(() => {
    const actor: CardActor = {
      db,
      workspaceId,
      memberId: readerMemberId,
      masker: input.masker,
    };
    ensureNamedMembers(
      actor,
      parties.map((one) => one.name),
    );
    withdrawMatches(db, workspaceId, { libraryKey: libraryKey(target), path });
    const state = newState(input, {
      candidates: partyCandidates(db, workspaceId, document.addedBy),
      refused: refusals(db, matchRejection),
      library: libraryKey(target),
      at: new Date(),
    });
    db.run(
      sql`UPDATE party_observation SET active = 0 WHERE library_key = ${state.library} AND path = ${path}`,
    );
    const { cards, sure } = linkCards(actor, state, parties);
    db.run(
      sql`DELETE FROM party_observation WHERE library_key = ${state.library} AND path = ${path} AND active = 0`,
    );
    groupHouseholds(
      actor,
      document.addedBy,
      state.candidates.map((c) => c.row),
      state.said,
    );
    noteRelations(actor, document, input.relations ?? [], parties, {
      cards,
      sure,
    });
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
