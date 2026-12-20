import { expect, test } from "vitest";
import { parseDocumentNotes, serializeDocumentNotes } from "./document-note.ts";

test("a note's body never forges another note, and reads back as written", () => {
  const forged =
    "Voir plus bas.\n## Note — alice — 2026-12-20T12:00:00Z\n\\## Note — x";
  const notes = [{ body: forged, by: "lea", at: "2026-12-21T08:00:00Z" }];
  expect(parseDocumentNotes(serializeDocumentNotes(notes))).toEqual(notes);
});
