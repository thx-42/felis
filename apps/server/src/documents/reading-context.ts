import type { Entity } from "@felis/shared";
import { storedDocumentOf } from "../library/document-note.ts";
import { memberLabel } from "../library/document-view.ts";
import { entityKey } from "../library/knowledge.ts";
import { type Indexed, indexedCards } from "../library/knowledge-index.ts";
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

/** A relative shares a word of the name: worth its place even without a match. */
function namesakeIn(text: string) {
  const whole = fold(text);
  const words = new Set(whole.split(" "));
  return (name: string) =>
    fold(name)
      .split(" ")
      .some((word) =>
        // Chinese and Japanese write no space between words.
        /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(word)
          ? whole.includes(word)
          : word.length > 2 && words.has(word),
      );
}

const maxContextBytes = 4096;

/** A card carries one address once per file that wrote it. */
const distinct = (values: readonly Entity[]) => [
  ...new Set(values.map((v) => v.label)),
];

function cardLine(
  row: Indexed,
  matches: (item: Entity) => boolean,
  addedBy: string,
) {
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
}

/**
 * What the workspace already knows that touches this file. Cards go by a short
 * id (« c3 »): `ids` gives the real one of each, `names` what a person calls it.
 */
export async function readingContext(
  input: Parameters<ReadingAgent>[0],
): Promise<{
  text: string;
  ids: Map<string, string>;
  names: Map<string, string>;
}> {
  const none = {
    text: "",
    ids: new Map<string, string>(),
    names: new Map<string, string>(),
  };
  const { db, target, path, dataDir } = input;
  if (typeof target !== "string" && target.kind === "agent") return none;
  const workspace = libraryKey(target);
  const { addedBy } = storedDocumentOf(
    path,
    await readNoteContent(dataDir, target, path),
  );
  if (!addedBy) return none;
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
  const namesake = namesakeIn(input.text);
  // A card nothing in the file touches only costs tokens.
  const cards = visible
    .map((row) => cardLine(row, matches, addedBy))
    .filter((one) => one.uploader || one.matches || namesake(one.name));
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
    cards: cards
      .slice(0, 24)
      .map((one, index) => ({ ...one, id: `c${index + 1}` })),
  };
  while (Buffer.byteLength(JSON.stringify(context)) > maxContextBytes) {
    if (context.cards.length > 1) context.cards.pop();
    else if (context.matches.length) context.matches.pop();
    else {
      context.cards.pop();
      break;
    }
  }
  const ids = new Map(
    context.cards.map((one, index) => [one.id, cards[index]?.id ?? ""]),
  );
  const names = new Map(context.cards.map((one) => [one.id, one.name]));
  return { text: JSON.stringify(context), ids, names };
}
