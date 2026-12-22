import type { Entity } from "@felis/shared";
import { storedDocumentOf } from "../library/document-note.ts";
import { memberLabel } from "../library/document-view.ts";
import { entityKey } from "../library/knowledge.ts";
import { indexedCards } from "../library/knowledge-index.ts";
import { libraryKey, readNoteContent } from "../library/note-file.ts";
import { addObjectLinks } from "../library/object-links.ts";
import { viewerOf } from "../people/card-access.ts";
import { fold } from "./entities.ts";
import { relatedFiles } from "./lookup.ts";
import { objectClues } from "./object-clues.ts";
import type { ReadingAgent } from "./reading-queue.ts";

// The new file has raw text but no model-extracted names or references yet.
function matchingEntity(keys: Set<string>, text: string) {
  const words = ` ${fold(text)} `;
  return (item: Entity) => {
    if (item.kind === "money" || item.kind === "date") return false;
    if (keys.has(entityKey(item))) return true;
    if (!["name", "company", "reference"].includes(item.kind)) return false;
    const label = fold(item.label);
    return label.length >= 4 && words.includes(` ${label} `);
  };
}

const maxContextBytes = 3072;

/** A card carries one address once per file that wrote it. */
const distinct = (values: readonly Entity[]) => [
  ...new Set(values.map((v) => v.label)),
];

export async function readingContext(input: Parameters<ReadingAgent>[0]) {
  const { db, target, path, dataDir } = input;
  if (typeof target !== "string" && target.kind === "agent") return "";
  const workspace = libraryKey(target);
  const { addedBy } = storedDocumentOf(
    path,
    await readNoteContent(dataDir, target, path),
  );
  if (!addedBy) return "";
  const files = relatedFiles(db, workspace, path, input.text);
  const keys = new Set(files.get(path)?.map(entityKey));
  for (const key of objectClues(input.text).keys())
    keys.add(`identifier:${key}`);
  const matches = matchingEntity(keys, input.text);
  const visible = indexedCards(db, workspace, viewerOf(db, workspace, addedBy));
  for (const row of visible)
    row.values = row.values.filter((value) => value.confirmed !== false);
  for (const key of addObjectLinks(db, workspace, visible, input.text))
    keys.add(`reference:${key}`);
  const cards = visible.map((row) => {
    const found = distinct(row.values.filter(matches)).slice(0, 5);
    const facts = distinct(
      row.values
        .filter((v) => v.source !== row.id || v.kind !== "identifier")
        .slice(1),
    ).filter((label) => !found.includes(label) && label !== row.label);
    return {
      id: row.id,
      name: row.label,
      kind: row.kind,
      ...(row.memberId === addedBy ? { uploader: true } : {}),
      ...(found.length ? { matches: found } : {}),
      ...(facts.length ? { facts: facts.slice(0, 6) } : {}),
    };
  });
  cards.sort(
    (a, b) =>
      Number(b.uploader ?? false) - Number(a.uploader ?? false) ||
      (b.matches?.length ?? 0) - (a.matches?.length ?? 0),
  );
  files.delete(path);
  const related = [...files].flatMap(([file, items]) => {
    const parties = items
      .filter((v) => v.kind === "name" || v.kind === "company")
      .slice(0, 4)
      .map((v) => [v.label, v.role]);
    const shared = items.filter(matches).map((v) => v.label);
    return shared.length ? [{ file, parties, shared: shared.slice(0, 3) }] : [];
  });
  const context = {
    uploader: await memberLabel(db, addedBy),
    matches: related
      .sort((a, b) => b.shared.length - a.shared.length)
      .slice(0, 4),
    cards: cards.slice(0, 24),
  };
  // Repeated values left out, this holds the cards 4096 bytes held before.
  while (Buffer.byteLength(JSON.stringify(context)) > maxContextBytes) {
    if (context.cards.length > 1) context.cards.pop();
    else if (context.matches.length) context.matches.pop();
    else {
      context.cards.pop();
      break;
    }
  }
  return JSON.stringify(context);
}
