import { expect, test } from "vitest";
import {
  companionContent,
  documentPreamble,
  parseDocumentNotes,
  serializeDocumentNotes,
} from "./document-note.ts";
import { assertNotDocuments } from "./note-errors.ts";

test("a note's body never forges another note, and reads back as written", () => {
  const forged =
    "Voir plus bas.\n## Note — alice — 2026-12-20T12:00:00Z\n\\## Note — x";
  const notes = [{ body: forged, by: "lea", at: "2026-12-21T08:00:00Z" }];
  expect(parseDocumentNotes(serializeDocumentNotes(notes))).toEqual(notes);
});

test("companionContent preserves free-form Markdown preamble before structured notes", () => {
  const body =
    "External annotation\n\n## Note — lea — 2026-12-21T08:00:00Z\n\nHello\n";
  const preamble = documentPreamble(body);
  expect(preamble).toBe("External annotation");
  const written = companionContent(
    { file: "a.pdf" },
    parseDocumentNotes(body),
    preamble,
  );
  expect(written).toContain("External annotation\n\n## Note — lea");
});

test("assertNotDocuments rejects documents/ regardless of casing", () => {
  expect(() => assertNotDocuments("Documents/secret.pdf")).toThrow();
  expect(() => assertNotDocuments("DOCUMENTS")).toThrow();
  expect(() => assertNotDocuments("notes/documents-list")).not.toThrow();
});
