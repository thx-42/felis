import type { DocumentParty } from "@felis/shared";
import type { Database } from "../db/database.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { fullerCardName } from "../people/card-fuller-name.ts";
import type { CardActor } from "../people/card-log.ts";
import { askMatch } from "../people/card-questions.ts";
import type { Ranked } from "../people/identity-resolve.ts";
import type { Field } from "../people/identity-stats.ts";
import { notePartyAbout } from "../people/party-about.ts";
import {
  addCardAlias,
  addPartyFacts,
  type CardMatch,
  createPartyCard,
} from "../people/party-card.ts";
import type { PartyCandidate } from "./party-candidates.ts";

function linkKnownCard(
  db: Database,
  candidate: PartyCandidate,
  name: string,
  party: DocumentParty,
  source: { name: string; path: string; at: Date; libraryKey: string },
): void {
  if (!candidate.names.includes(name)) {
    addCardAlias(db, candidate.row.id, name, false);
  }
  fullerCardName(db, candidate.row, name);
  addPartyFacts(db, candidate.row, party.data, source);
}

export type LinkState = {
  db: Database;
  path: string;
  document: StoredDocument;
  readerMemberId: string;
  library: string;
  candidates: PartyCandidate[];
  /** Whether a person already said this card does not bear this name. */
  refused: (cardId: string, name: string) => boolean;
  linked: CardMatch[];
  currentCards: Set<string>;
  /** Those of them that are only a question so far: no tie is written there. */
  asked: Set<string>;
  /** The cards this document names in full, linked or asked about. */
  inFull: Set<string>;
  /** Couples and families recognised by being named together. */
  companions: Map<string, Eligible>;
  firstNames: string[];
  /** What this very document says of each card it links. */
  said: Map<string, Field[]>;
  at: Date;
};
type Eligible = PartyCandidate & {
  kind: "person" | "company";
  companion?: boolean;
};

export const eligible = (one: PartyCandidate): Eligible => ({
  ...one,
  kind: one.row.kind === "company" ? "company" : "person",
});

/** The cards a name may be: those it was not refused for. */
export function eligibleFor(
  state: LinkState,
  party: DocumentParty,
  name: string,
) {
  const companion = state.companions.get(party.name)?.row.id;
  return state.candidates
    .filter((c) => !state.refused(c.row.id, name))
    .map((c) => ({ ...eligible(c), companion: c.row.id === companion }));
}

function noteLinked(
  state: LinkState,
  row: { id: string; name: string },
  data: readonly Field[],
) {
  state.currentCards.add(row.id);
  state.asked.delete(row.id);
  state.said.set(row.id, [...(state.said.get(row.id) ?? []), ...data]);
  if (!state.linked.some((one) => one.id === row.id)) {
    state.linked.push({ id: row.id, name: row.name });
  }
}

export type Reading = { party: DocumentParty; name: string };

const sourceOf = (state: LinkState) => ({
  name: state.document.name,
  path: state.path,
  at: state.at,
});

export function linkTo(
  actor: CardActor,
  state: LinkState,
  { party, name }: Reading,
  candidate: PartyCandidate,
) {
  const source = sourceOf(state);
  linkKnownCard(state.db, candidate, name, party, {
    ...source,
    libraryKey: state.library,
  });
  notePartyAbout(actor, candidate.row, party, {
    ...source,
    addedBy: state.document.addedBy,
  });
  noteLinked(state, candidate.row, party.data);
}

export function askAbout(
  actor: CardActor,
  state: LinkState,
  { party, name }: Reading,
  best: Omit<Ranked<Eligible>, "candidate">,
  candidate: PartyCandidate,
) {
  // Probably this card: a relation « same person » to it is no news.
  state.currentCards.add(candidate.row.id);
  state.asked.add(candidate.row.id);
  askMatch(actor, candidate.row, {
    name,
    libraryKey: state.library,
    path: state.path,
    file: { name: state.document.name, addedBy: state.document.addedBy },
    party,
    reasons: best.reasons,
    confidence: best.score,
    compared: best,
  });
}

export function createCard(
  actor: CardActor,
  state: LinkState,
  { party, name }: Reading,
) {
  const source = sourceOf(state);
  const row = createPartyCard(state.db, actor, party, {
    name,
    owner: state.document.addedBy,
    originDocPath: state.path,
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
  addPartyFacts(state.db, row, party.data, {
    ...source,
    libraryKey: state.library,
  });
  notePartyAbout(actor, row, party, {
    ...source,
    addedBy: state.document.addedBy,
  });
  noteLinked(state, row, party.data);
}
