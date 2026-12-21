import { documentPartySchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { card } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import {
  type StoredDocument,
  storedDocumentOf,
} from "../library/document-note.ts";
import { addCardToDocument } from "../library/document-store.ts";
import { readNoteContent, targetOfLibraryKey } from "../library/note-file.ts";
import type { CardActor } from "./card-log.ts";
import type { CardRow, QuestionRow } from "./card-rows.ts";
import { normalizedPartyName } from "./name-match.ts";
import { addCardAlias, addPartyFacts, createPartyCard } from "./party-card.ts";

export const matchPayloadSchema = z.object({
  libraryKey: z.string().min(1),
  path: z.string().min(1),
  /** Which file it was: a later file at the same path is another one. */
  file: z.object({
    name: z.string(),
    addedBy: z.string().nullable(),
  }),
  party: documentPartySchema,
});
export type MatchPayload = z.infer<typeof matchPayloadSchema>;

/** The document a match question is about, unless it has been deleted. */
export async function readMatchDocument(
  actor: CardActor,
  payload: MatchPayload | null,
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
  addPartyFacts(actor.db, cardRow.id, payload.party.data, {
    name: document.name,
    path: payload.path,
    at: now,
  });
}

function existingPartyCard(
  actor: CardActor,
  party: MatchPayload["party"],
): CardRow | undefined {
  const kind = party.kind;
  const name = normalizedPartyName(party.name.trim(), kind);
  return actor.db
    .select()
    .from(card)
    .where(eq(card.workspaceId, actor.workspaceId))
    .all()
    .find(
      (row) =>
        (row.kind === "company") === (kind === "company") &&
        normalizedPartyName(row.name, kind) === name,
    );
}

function applyMatchNo(
  actor: CardActor,
  payload: MatchPayload,
  document: StoredDocument,
  now: Date,
): string {
  const known = existingPartyCard(actor, payload.party);
  const cardId =
    known?.id ??
    createPartyCard(actor.db, actor, payload.party, {
      name: payload.party.name.trim(),
      owner: document.addedBy,
      originDocPath: payload.path,
      readerMemberId: document.classifiedBy ?? actor.memberId,
      at: now,
    }).id;
  // What the document said about them stays, as for any new card.
  addPartyFacts(actor.db, cardId, payload.party.data, {
    name: document.name,
    path: payload.path,
    at: now,
  });
  return cardId;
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
  if (answer === "no") return applyMatchNo(actor, payload, document, now);
  if (!cardRow) return null;
  applyMatchYes(actor, cardRow, payload, document, now);
  return cardRow.id;
}

/** Writes the linked card into the document header after the transaction. */
export async function linkMatchDocument(
  actor: CardActor,
  payload: MatchPayload | null,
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
