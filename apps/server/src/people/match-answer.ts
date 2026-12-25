import { partyCandidates } from "../documents/party-candidates.ts";
import { AppError } from "../errors.ts";
import {
  type StoredDocument,
  storedDocumentOf,
} from "../library/document-note.ts";
import { addCardToDocument } from "../library/document-people.ts";
import { readNoteContent, targetOfLibraryKey } from "../library/note-file.ts";
import { fullerCardName } from "./card-fuller-name.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow, QuestionRow } from "./card-rows.ts";
import { libraryThreshold } from "./confidence.ts";
import { rejected, rememberRejection } from "./fact-review.ts";
import { hasIdentifier, isFirstNameOnly } from "./first-name.ts";
import { bestCandidate, decide } from "./identity-resolve.ts";
import {
  type MatchPayload,
  type MatchTarget,
  matchRejection,
} from "./match-payload.ts";
import { withoutHonorific } from "./name-parse.ts";
import { addCardAlias, addPartyFacts, createPartyCard } from "./party-card.ts";

/** The document a match question is about, unless it has been deleted. */
export async function readMatchDocument(
  actor: CardActor,
  payload: MatchTarget | null,
): Promise<StoredDocument | null> {
  if (payload === null || actor.dataDir === undefined) return null;
  const target = targetOfLibraryKey(payload.libraryKey);
  try {
    const content = await readNoteContent(actor.dataDir, target, payload.path);
    const stored = storedDocumentOf(payload.path, content);
    const same =
      stored.name === payload.file.name &&
      stored.addedBy === payload.file.addedBy;
    return same ? stored : null;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOTE_NOT_FOUND") {
      return null;
    }
    throw error;
  }
}

function applyMatchYes(
  actor: CardActor,
  cardRow: CardRow,
  payload: MatchPayload,
  document: StoredDocument,
  now: Date,
): void {
  const name = payload.party.name.trim();
  if (name !== cardRow.name) addCardAlias(actor.db, cardRow.id, name, true);
  fullerCardName(actor.db, cardRow, name);
  addPartyFacts(actor.db, cardRow, payload.party.data, {
    name: document.name,
    path: payload.path,
    at: now,
  });
}

/**
 * Not that card, but maybe another one, matched as when a file is read: a
 * second "no" about the same name must not create a second card.
 */
function otherCard(
  actor: CardActor,
  payload: MatchPayload,
  document: StoredDocument,
): CardRow | undefined {
  const name = withoutHonorific(payload.party.name);
  const linkAt = libraryThreshold(actor.db, actor.workspaceId);
  const candidates = partyCandidates(
    actor.db,
    actor.workspaceId,
    document.addedBy,
  )
    .filter((one) => !rejected(actor.db, one.row.id, matchRejection, name))
    .map((one) => ({
      ...one,
      kind:
        one.row.kind === "company" ? ("company" as const) : ("person" as const),
    }));
  const best = bestCandidate(name, payload.party, candidates, linkAt);
  return decide(best, linkAt, payload.party.kind) === "link"
    ? best?.candidate.row
    : undefined;
}

function applyMatchNo(
  actor: CardActor,
  payload: MatchPayload,
  document: StoredDocument,
  now: Date,
): string | null {
  const { party } = payload;
  const other = otherCard(actor, payload, document);
  // « Léa » is not that relative: she stays a word of the document.
  if (!other && isFirstNameOnly(party) && !hasIdentifier(party)) return null;
  const row =
    other ??
    createPartyCard(actor.db, actor, payload.party, {
      name: payload.party.name.trim(),
      owner: document.addedBy,
      originDocPath: payload.path,
      readerMemberId: document.classifiedBy ?? actor.memberId,
      at: now,
    });
  // What the document said about them stays, as for any new card.
  addPartyFacts(actor.db, row, payload.party.data, {
    name: document.name,
    path: payload.path,
    at: now,
  });
  return row.id;
}

/**
 * Applies a match answer inside its transaction: yes joins the card and
 * confirms the alias and facts, no creates a provisional card. Returns the
 * card id to link to the document header, or null when there is no link.
 */
export function applyMatchAnswer(
  actor: CardActor,
  row: QuestionRow,
  cardRow: CardRow | undefined,
  answer: "yes" | "no",
  now: Date,
  payload: MatchPayload | null,
  document: StoredDocument | null,
): string | null {
  if (row.kind !== "match" || payload === null || document === null) {
    return null;
  }
  if (answer === "no") {
    // A refused pair is never proposed again for this card.
    if (cardRow)
      rememberRejection(actor.db, cardRow.id, {
        key: matchRejection,
        value: withoutHonorific(payload.party.name),
      });
    return applyMatchNo(actor, payload, document, now);
  }
  if (!cardRow) return null;
  applyMatchYes(actor, cardRow, payload, document, now);
  return cardRow.id;
}

/** Writes the linked card into the document header after the transaction. */
export async function linkMatchDocument(
  actor: CardActor,
  payload: MatchTarget | null,
  cardId: string | null,
): Promise<void> {
  if (payload === null || cardId === null || actor.dataDir === undefined) {
    return;
  }
  await addCardToDocument(
    { db: actor.db, dataDir: actor.dataDir },
    targetOfLibraryKey(payload.libraryKey),
    payload.path,
    cardId,
  );
}
