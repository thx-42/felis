import { indexDocument } from "../library/document-index.ts";
import { listStoredDocuments } from "../library/document-people.ts";
import { memberLabel } from "../library/document-view.ts";
import { entityKey } from "../library/knowledge.ts";
import { indexedCards, indexedFiles } from "../library/knowledge-index.ts";
import { libraryKey } from "../library/note-file.ts";
import { viewerOf } from "../people/card-access.ts";
import type { ReadingAgent } from "./reading-queue.ts";

export async function readingContext(input: Parameters<ReadingAgent>[0]) {
  const { db, target, path, dataDir } = input;
  if (typeof target !== "string" && target.kind === "agent") return "";
  const workspace = libraryKey(target);
  const docs = await listStoredDocuments({ db, dataDir }, target);
  const addedBy = docs.find((doc) => doc.path === path)?.addedBy;
  if (!addedBy) return "";
  let files = indexedFiles(db, workspace);
  const missing = docs.filter((doc) => !files.has(doc.path));
  for (const doc of missing) indexDocument(db, target, doc);
  if (missing.length) files = indexedFiles(db, workspace);
  const keys = new Set(files.get(path)?.map(entityKey));
  const matches = (item: Parameters<typeof entityKey>[0]) =>
    keys.has(entityKey(item));
  const cards = indexedCards(
    db,
    workspace,
    viewerOf(db, workspace, addedBy),
  ).map((row) => ({
    id: row.id,
    name: row.label,
    kind: row.kind,
    uploader: row.memberId === addedBy,
    matches: row.values
      .filter(matches)
      .map((v) => v.label)
      .slice(0, 5),
    facts: row.values.slice(1, 7).map((v) => v.label),
  }));
  cards.sort(
    (a, b) =>
      Number(b.uploader) - Number(a.uploader) ||
      b.matches.length - a.matches.length,
  );
  const visible = new Set(docs.map((doc) => doc.path));
  files.delete(path);
  const related = [...files].flatMap(([file, items]) => {
    if (!visible.has(file)) return [];
    const parties = items
      .filter((v) => v.kind === "name" || v.kind === "company")
      .slice(0, 4)
      .map((v) => [v.label, v.role]);
    const shared = items.filter(matches).map((v) => v.label);
    return shared.length ? [{ file, parties, shared: shared.slice(0, 3) }] : [];
  });
  const context = {
    uploader: await memberLabel(db, addedBy),
    matches: related.slice(0, 4),
    cards: cards.slice(0, 24),
  };
  while (Buffer.byteLength(JSON.stringify(context)) > 4096) {
    if (context.cards.length > 1) context.cards.pop();
    else if (context.matches.length) context.matches.pop();
    else {
      context.cards.pop();
      break;
    }
  }
  return JSON.stringify(context);
}
