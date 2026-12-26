import {
  type DocumentPerson,
  type DocumentProblem,
  type DocumentStage,
  type DocumentSummary,
  documentSummarySchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { card } from "../db/schema.ts";
import { type CardViewer, maySeeCard } from "../people/card-access.ts";
import { ensureDocumentTables, sqliteOf } from "./document-index.ts";

export type IndexedDocumentRow = {
  path: string;
  status: string;
  stage: DocumentStage;
  problem: DocumentProblem | null;
  name: string;
  title: string | null;
  added_by: string | null;
  media_type: string;
  kind: string | null;
  date: string;
  note_count: number;
  classified_by: string | null;
};

/** Lists document metadata directly from SQLite, without touching the filesystem. */
export function listIndexedDocumentRows(
  db: Database,
  scope: string,
): IndexedDocumentRow[] {
  ensureDocumentTables(db);
  return sqliteOf(db)
    .prepare(
      `SELECT t.path, t.status, t.stage, t.problem, m.name, m.title, m.added_by, m.media_type, m.kind, m.date,
         m.note_count, m.classified_by
       FROM document_text t
       JOIN document_meta m
         ON m.library_key = t.library_key AND m.path = t.path
       WHERE t.library_key = ?
       ORDER BY t.path ASC`,
    )
    .all(scope) as IndexedDocumentRow[];
}

/** The day each file of a library is dated. */
export function documentDates(db: Database, scope: string) {
  ensureDocumentTables(db);
  const rows = sqliteOf(db)
    .prepare(
      "SELECT path, date FROM document_meta WHERE library_key = ? AND date <> ''",
    )
    .all(scope) as { path: string; date: string }[];
  return new Map(rows.map(({ path, date }) => [path, date]));
}

/** When each file of a library was last indexed; null for an older index. */
export function indexedTimes(
  db: Database,
  scope: string,
): { path: string; indexed_at: number | null }[] {
  ensureDocumentTables(db);
  return sqliteOf(db)
    .prepare(
      `SELECT t.path, m.indexed_at
       FROM document_text t
       LEFT JOIN document_meta m
         ON m.library_key = t.library_key AND m.path = t.path
       WHERE t.library_key = ?`,
    )
    .all(scope) as { path: string; indexed_at: number | null }[];
}

/** The visible linked cards of every document of one library, in link order. */
export function peopleByPath(
  db: Database,
  scope: string,
  workspaceId: string,
  viewer: CardViewer,
): Map<string, DocumentPerson[]> {
  ensureDocumentTables(db);
  const links = sqliteOf(db)
    .prepare(
      `SELECT path, card_id
       FROM document_person
       WHERE library_key = ?
       ORDER BY path ASC, position ASC`,
    )
    .all(scope) as Array<{ path: string; card_id: string }>;
  const result = new Map<string, DocumentPerson[]>();
  if (links.length === 0) return result;
  const visible = new Map<string, DocumentPerson>();
  for (const row of db
    .select()
    .from(card)
    .where(eq(card.workspaceId, workspaceId))
    .all()) {
    if (maySeeCard(viewer, row)) {
      visible.set(row.id, { cardId: row.id, name: row.name, kind: row.kind });
    }
  }
  for (const link of links) {
    const person = visible.get(link.card_id);
    if (!person) continue;
    const list = result.get(link.path);
    if (list) list.push(person);
    else result.set(link.path, [person]);
  }
  return result;
}

export type CardDocumentMeta = {
  path: string;
  name: string;
  kind: string | null;
  date: string;
};

/** Documents linked to one card, directly from SQLite. */
export function cardDocumentRows(
  db: Database,
  scope: string,
  cardId: string,
): CardDocumentMeta[] {
  ensureDocumentTables(db);
  return sqliteOf(db)
    .prepare(
      `SELECT m.path, m.name, m.kind, m.date
       FROM document_person p
       JOIN document_meta m
         ON m.library_key = p.library_key AND m.path = p.path
       WHERE p.library_key = ? AND p.card_id = ?
       ORDER BY m.path ASC`,
    )
    .all(scope, cardId) as CardDocumentMeta[];
}

/** The cards sharing documents with `cardId`, those sharing the most first. */
export function cardNeighbourIds(
  db: Database,
  scope: string,
  cardId: string,
): string[] {
  ensureDocumentTables(db);
  const rows = sqliteOf(db)
    .prepare(
      `SELECT p2.card_id
       FROM document_person p1
       JOIN document_person p2
         ON p2.library_key = p1.library_key AND p2.path = p1.path
       WHERE p1.library_key = ? AND p1.card_id = ? AND p2.card_id != ?
       GROUP BY p2.card_id
       ORDER BY COUNT(*) DESC, p2.card_id ASC`,
    )
    .all(scope, cardId, cardId) as Array<{ card_id: string }>;
  return rows.map((row) => row.card_id);
}

/** Builds a validated DocumentSummary from an indexed SQLite row. */
export function summaryFromIndexedRow(
  row: IndexedDocumentRow,
  people: DocumentPerson[],
  names: { classifiedBy: string | null; addedBy: string | null },
  position: number | null,
): DocumentSummary {
  return documentSummarySchema.parse({
    path: row.path,
    name: row.name,
    title: row.title,
    addedBy: names.addedBy,
    mediaType: row.media_type,
    type: row.kind,
    date: row.date,
    status: row.status,
    stage: row.stage,
    problem: row.problem,
    position,
    noteCount: row.note_count,
    people,
    classifiedBy: names.classifiedBy,
  });
}
