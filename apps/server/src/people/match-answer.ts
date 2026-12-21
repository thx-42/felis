import { documentPartySchema } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { addCardToDocument } from "../library/document-cards.ts";
import {
  type StoredDocument,
  storedDocumentOf,
} from "../library/document-note.ts";
import { readNoteContent, targetOfLibraryKey } from "../library/note-file.ts";
import { fullerCardName } from "./card-fuller-name.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow, QuestionRow } from "./card-rows.ts";
import { rememberRejection } from "./fact-review.ts";
import { withoutHonorific } from "./name-parse.ts";
import { addCardAlias, addPartyFacts, createPartyCard } from "./party-card.ts";

/** Key of the rejection memory for « this name is not this card ». */
export const matchRejection = "match";

const matchTargetShape = {
  libraryKey: z.string().min(1),
  path: z.string().min(1),
  /** Which file it was: a later file at the same path is another one. */
  file: z.object({
    name: z.string(),
    addedBy: z.string().nullable(),
  }),
  party: documentPartySchema,
};
const matchTargetSchema = z.object(matchTargetShape);
export type MatchTarget = z.infer<typeof matchTargetSchema>;

export const matchPayloadSchema = z.object({
  ...matchTargetShape,
  confidence: z.number().int().min(0).max(100).optional(),
  /** Other documents naming the same person: one question settles them all. */
  others: z.array(matchTargetSchema).optional(),
});
export type MatchPayload = z.infer<typeof matchPayloadSchema>;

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

function applyMatchNo(
  actor: CardActor,
  payload: MatchPayload,
  document: StoredDocument,
  now: Date,
): string {
  const created = createPartyCard(actor.db, actor, payload.party, {
    name: payload.party.name.trim(),
    owner: document.addedBy,
    originDocPath: payload.path,
    readerMemberId: document.classifiedBy ?? actor.memberId,
    at: now,
  });
  // What the document said about them stays, as for any new card.
  addPartyFacts(actor.db, created, payload.party.data, {
    name: document.name,
    path: payload.path,
    at: now,
  });
  return created.id;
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
