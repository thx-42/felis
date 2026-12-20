import { newId } from "../db/id.ts";
import { cardNote } from "../db/schema.ts";
import { type CardActor, logCardChange } from "./card-log.ts";
import type { CardRow, NoteRow } from "./card-rows.ts";

/** Notes are only added: a correction is a new note, signed and dated. */
export function addNote(
  actor: CardActor,
  cardRow: CardRow,
  body: string,
): NoteRow {
  const row: NoteRow = {
    id: newId(),
    cardId: cardRow.id,
    body,
    authorMemberId: actor.memberId,
    at: new Date(),
  };
  actor.db.insert(cardNote).values(row).run();
  logCardChange(actor, {
    objectId: cardRow.id,
    summaryKey: "noteAdded",
    summaryParams: { name: cardRow.name },
    after: { body: body.slice(0, 500) },
  });
  return row;
}
