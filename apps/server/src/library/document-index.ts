import {
  type DocumentHit,
  type DocumentSummary,
  documentStatusSchema,
} from "@felis/shared";
import type BetterSqlite3 from "better-sqlite3";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { type StoredDocument, storedDocumentOf } from "./document-note.ts";
import {
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  type NoteContent,
  serializeNoteContent,
  writeNoteContent,
} from "./note-file.ts";

type DatabaseWithClient = Database & { $client: BetterSqlite3.Database };

function sqliteOf(db: Database): BetterSqlite3.Database {
  return (db as DatabaseWithClient).$client;
}

const prepared = new WeakSet<Database>();

/** Same FTS5 tokenizer as notes; metadata is cached beside it for searches. */
export function ensureDocumentTables(db: Database): void {
  if (prepared.has(db)) return;
  sqliteOf(db).exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS document_fts USING fts5(
      library_key UNINDEXED,
      path UNINDEXED,
      name,
      data,
      notes,
      text,
      tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TABLE IF NOT EXISTS document_meta (
      library_key TEXT,
      path TEXT,
      name TEXT,
      media_type TEXT,
      kind TEXT,
      date TEXT,
      status TEXT,
      note_count INTEGER,
      classified_by TEXT,
      indexed_at INTEGER,
      fts_rowid INTEGER,
      PRIMARY KEY(library_key, path)
    );
    CREATE INDEX IF NOT EXISTS document_meta_kind
      ON document_meta(library_key, kind);
    CREATE TABLE IF NOT EXISTS document_person (
      library_key TEXT NOT NULL,
      path TEXT NOT NULL,
      card_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      PRIMARY KEY(library_key, path, card_id)
    );
    CREATE INDEX IF NOT EXISTS document_person_card
      ON document_person(library_key, card_id);
    CREATE TRIGGER IF NOT EXISTS document_workspace_cleanup
    AFTER DELETE ON workspace
    BEGIN
      DELETE FROM document_fts WHERE library_key = OLD.id;
      DELETE FROM document_meta WHERE library_key = OLD.id;
      DELETE FROM document_person WHERE library_key = OLD.id;
      DELETE FROM document_text WHERE library_key = OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS document_agent_cleanup
    AFTER DELETE ON agent
    BEGIN
      DELETE FROM document_fts WHERE library_key = 'agent:' || OLD.id;
      DELETE FROM document_meta WHERE library_key = 'agent:' || OLD.id;
      DELETE FROM document_person WHERE library_key = 'agent:' || OLD.id;
      DELETE FROM document_text WHERE library_key = 'agent:' || OLD.id;
    END;
  `);
  const cols = sqliteOf(db)
    .prepare("PRAGMA table_info(document_meta)")
    .all() as Array<{ name: string }>;
  // Rows of an older index keep a null time: they are read again once, which
  // also fills the links to people it did not hold.
  for (const [name, type] of [
    ["classified_by", "TEXT"],
    ["indexed_at", "INTEGER"],
    ["fts_rowid", "INTEGER"],
  ]) {
    if (cols.some((col) => col.name === name)) continue;
    sqliteOf(db).exec(`ALTER TABLE document_meta ADD COLUMN ${name} ${type}`);
  }
  prepared.add(db);
}

/**
 * Takes a file out of the search. Its path is not indexed there: looking for it
 * reads the whole table, so the row is found by its number, except for a row
 * written before that number was kept.
 */
function removeFromSearch(
  sqlite: BetterSqlite3.Database,
  scope: string,
  path: string,
): void {
  const row = sqlite
    .prepare(
      "SELECT fts_rowid FROM document_meta WHERE library_key = ? AND path = ?",
    )
    .get(scope, path) as { fts_rowid: number | null } | undefined;
  if (row === undefined) return;
  if (row.fts_rowid === null) {
    sqlite
      .prepare("DELETE FROM document_fts WHERE library_key = ? AND path = ?")
      .run(scope, path);
    return;
  }
  sqlite.prepare("DELETE FROM document_fts WHERE rowid = ?").run(row.fts_rowid);
}

/** A file gone from the library is gone from its search and follow-ups too. */
export function forgetDocument(
  db: Database,
  target: LibraryTarget,
  path: string,
): void {
  ensureDocumentTables(db);
  const scope = libraryKey(target);
  const sqlite = sqliteOf(db);
  removeFromSearch(sqlite, scope, path);
  for (const table of ["document_meta", "document_person", "document_text"]) {
    sqlite
      .prepare(`DELETE FROM ${table} WHERE library_key = ? AND path = ?`)
      .run(scope, path);
  }
  // Its proposed follow-up goes too: a new file at the same path gets its own.
  sqlite
    .prepare(
      "DELETE FROM follow_up WHERE library_key = ? AND doc_path = ? AND status = 'proposed'",
    )
    .run(scope, path);
}

function textRowOf(db: Database, scope: string, path: string) {
  return db
    .select({ status: documentText.status, text: documentText.text })
    .from(documentText)
    .where(and(eq(documentText.libraryKey, scope), eq(documentText.path, path)))
    .get();
}

/** Writes one document into the FTS index and its metadata cache. */
export function indexDocument(
  db: Database,
  target: LibraryTarget,
  doc: StoredDocument,
): void {
  ensureDocumentTables(db);
  const scope = libraryKey(target);
  const sqlite = sqliteOf(db);
  const row = textRowOf(db, scope, doc.path);
  const dataText = doc.data
    .map((item) => `${item.key} ${item.value} ${item.where}`)
    .join("\n");
  const notesText = doc.notes.map((note) => note.body).join("\n\n");
  const text = row?.text ?? "";
  sqlite.transaction(() => {
    removeFromSearch(sqlite, scope, doc.path);
    const { lastInsertRowid } = sqlite
      .prepare(
        `INSERT INTO document_fts
           (library_key, path, name, data, notes, text)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(scope, doc.path, doc.name, dataText, notesText, text);
    sqlite
      .prepare(
        `INSERT INTO document_meta
           (library_key, path, name, media_type, kind, date, status, note_count, classified_by, indexed_at, fts_rowid)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(library_key, path) DO UPDATE SET
           name = excluded.name,
           media_type = excluded.media_type,
           kind = excluded.kind,
           date = excluded.date,
           status = excluded.status,
           note_count = excluded.note_count,
           classified_by = excluded.classified_by,
           indexed_at = excluded.indexed_at,
           fts_rowid = excluded.fts_rowid`,
      )
      .run(
        scope,
        doc.path,
        doc.name,
        doc.mediaType,
        doc.type,
        doc.date,
        row?.status ?? "pending",
        doc.notes.length,
        doc.classifiedBy,
        Date.now(),
        lastInsertRowid,
      );
    sqlite
      .prepare("DELETE FROM document_person WHERE library_key = ? AND path = ?")
      .run(scope, doc.path);
    const insertPerson = sqlite.prepare(
      `INSERT OR IGNORE INTO document_person
         (library_key, path, card_id, position)
       VALUES (?, ?, ?, ?)`,
    );
    for (const [index, cardId] of doc.people.entries()) {
      insertPerson.run(scope, doc.path, cardId, index);
    }
  })();
}

/** Saves a new header; the notes and words under it stay as they are on disk. */
export async function writeDocumentHeader(
  deps: { db: Database; dataDir: string },
  target: LibraryTarget,
  path: string,
  content: NoteContent,
): Promise<void> {
  await writeNoteContent(
    libraryRoot(deps.dataDir, target),
    path,
    serializeNoteContent(content.header, content.body),
  );
  indexDocument(deps.db, target, storedDocumentOf(path, content));
}

function queryTerms(query: string): string[] {
  const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.map((word) => word.toLowerCase()))];
}

function matchExpression(terms: string[], joiner: "AND" | "OR"): string {
  return terms.map((term) => `"${term}"*`).join(` ${joiner} `);
}

const searchRowSchema = z.object({
  path: z.string(),
  name_snippet: z.string(),
  data_snippet: z.string(),
  notes_snippet: z.string(),
  text_snippet: z.string(),
  score: z.number(),
  name: z.string(),
  media_type: z.string(),
  kind: z.string().nullable(),
  date: z.string(),
  status: documentStatusSchema,
  note_count: z.number().int().nonnegative(),
});

type SearchRow = z.infer<typeof searchRowSchema>;
type DocumentHitPlace = DocumentHit["where"];

const hitColumns = [
  { where: "name", snippet: "name_snippet" },
  { where: "data", snippet: "data_snippet" },
  { where: "notes", snippet: "notes_snippet" },
  { where: "text", snippet: "text_snippet" },
] as const satisfies readonly {
  where: DocumentHitPlace;
  snippet: keyof SearchRow;
}[];

// Unicode noncharacters: control characters do occur in the text of some PDFs.
const hitStart = "\uFDD0";
const hitEnd = "\uFDD1";

function cleanSnippet(snippet: string): string {
  return snippet.replaceAll(hitStart, "").replaceAll(hitEnd, "").trim();
}

function hitOf(row: SearchRow): { where: DocumentHitPlace; snippet: string } {
  for (const entry of hitColumns) {
    const raw = String(row[entry.snippet]);
    if (raw.includes(hitStart)) {
      return { where: entry.where, snippet: cleanSnippet(raw) };
    }
  }
  return { where: "name", snippet: cleanSnippet(row.name_snippet) };
}

function summaryOf(
  row: SearchRow,
  hit: { where: DocumentHitPlace; snippet: string },
): DocumentSummary {
  return {
    path: row.path,
    name: row.name,
    mediaType: row.media_type,
    type: row.kind,
    date: row.date,
    status: row.status,
    noteCount: row.note_count,
    hit,
    people: [],
    classifiedBy: null,
  };
}

const searchQuery = `SELECT document_fts.path AS path,
    snippet(document_fts, 2, '${hitStart}', '${hitEnd}', '…', 16) AS name_snippet,
    snippet(document_fts, 3, '${hitStart}', '${hitEnd}', '…', 16) AS data_snippet,
    snippet(document_fts, 4, '${hitStart}', '${hitEnd}', '…', 16) AS notes_snippet,
    snippet(document_fts, 5, '${hitStart}', '${hitEnd}', '…', 16) AS text_snippet,
    bm25(document_fts) AS score,
    document_meta.name AS name,
    document_meta.media_type AS media_type,
    document_meta.kind AS kind,
    document_meta.date AS date,
    document_text.status AS status,
    document_meta.note_count AS note_count
  FROM document_fts
  JOIN document_meta
    ON document_meta.library_key = document_fts.library_key
   AND document_meta.path = document_fts.path
  JOIN document_text
    ON document_text.library_key = document_fts.library_key
   AND document_text.path = document_fts.path
  WHERE document_fts MATCH ? AND document_fts.library_key = ?
  ORDER BY score
  LIMIT ?`;

const priorities: Record<DocumentHitPlace, number> = {
  name: 0,
  data: 1,
  notes: 2,
  text: 3,
};

function rankedSummaries(rows: SearchRow[]): DocumentSummary[] {
  return rows
    .map((row) => {
      const hit = hitOf(row);
      return {
        summary: summaryOf(row, hit),
        priority: priorities[hit.where],
        score: row.score,
      };
    })
    .sort(
      (left, right) =>
        left.priority - right.priority ||
        left.score - right.score ||
        left.summary.path.localeCompare(right.summary.path),
    )
    .map((entry) => entry.summary);
}

/**
 * Finds files by name, noted data, notes or read text in one library only.
 * A caller that filters the hits afterwards asks for more of them.
 */
export function searchDocuments(
  db: Database,
  target: LibraryTarget,
  query: string,
  limit = 50,
): DocumentSummary[] {
  ensureDocumentTables(db);
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const scope = libraryKey(target);
  const sqlite = sqliteOf(db);
  const andExpression = matchExpression(terms, "AND");
  const orExpression = matchExpression(terms, "OR");
  const select = sqlite.prepare(searchQuery);
  let raw = select.all(andExpression, scope, limit);
  if (raw.length === 0 && terms.length > 1) {
    raw = select.all(orExpression, scope, limit);
  }
  const rows = z.array(searchRowSchema).parse(raw);
  return rankedSummaries(rows);
}
