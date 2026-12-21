import {
  type DocumentHit,
  type DocumentSummary,
  documentProblemSchema,
  documentStageSchema,
  documentStatusSchema,
} from "@felis/shared";
import type BetterSqlite3 from "better-sqlite3";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import type { StoredDocument } from "./document-note.ts";
import { indexEntities } from "./knowledge-index.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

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
      PRIMARY KEY(library_key, path)
    );
    CREATE TRIGGER IF NOT EXISTS document_workspace_cleanup
    AFTER DELETE ON workspace
    BEGIN
      DELETE FROM document_fts WHERE library_key = OLD.id;
      DELETE FROM document_meta WHERE library_key = OLD.id;
      DELETE FROM document_text WHERE library_key = OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS document_agent_cleanup
    AFTER DELETE ON agent
    BEGIN
      DELETE FROM document_fts WHERE library_key = 'agent:' || OLD.id;
      DELETE FROM document_meta WHERE library_key = 'agent:' || OLD.id;
      DELETE FROM document_text WHERE library_key = 'agent:' || OLD.id;
    END;
  `);
  prepared.add(db);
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
  for (const table of ["document_fts", "document_meta", "document_text"]) {
    sqlite
      .prepare(`DELETE FROM ${table} WHERE library_key = ? AND path = ?`)
      .run(scope, path);
  }
  // Its proposed follow-up goes too: a new file at the same path gets its own.
  sqlite
    .prepare("DELETE FROM follow_up WHERE library_key = ? AND doc_path = ?")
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
  // Found by its readable title as well as its file name.
  const nameText = [doc.title, doc.name].filter(Boolean).join("\n");
  const text = row?.text ?? "";
  sqlite.transaction(() => {
    if (row) indexEntities(db, scope, doc, text);
    sqlite
      .prepare("DELETE FROM document_fts WHERE library_key = ? AND path = ?")
      .run(scope, doc.path);
    sqlite
      .prepare(
        `INSERT INTO document_fts
           (library_key, path, name, data, notes, text)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(scope, doc.path, nameText, dataText, notesText, text);
    sqlite
      .prepare(
        `INSERT INTO document_meta
           (library_key, path, name, media_type, kind, date, status, note_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(library_key, path) DO UPDATE SET
           name = excluded.name,
           media_type = excluded.media_type,
           kind = excluded.kind,
           date = excluded.date,
           status = excluded.status,
           note_count = excluded.note_count`,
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
      );
  })();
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
  stage: documentStageSchema,
  problem: documentProblemSchema.nullable(),
  status: documentStatusSchema,
  note_count: z.number().int().nonnegative(),
});

type SearchRow = z.infer<typeof searchRowSchema>;
type DocumentHitPlace = DocumentHit["where"];

const hitColumns = [
  { where: "name", column: "name", snippet: "name_snippet" },
  { where: "data", column: "data", snippet: "data_snippet" },
  { where: "notes", column: "notes", snippet: "notes_snippet" },
  { where: "text", column: "text", snippet: "text_snippet" },
] as const satisfies readonly {
  where: DocumentHitPlace;
  column: string;
  snippet: keyof SearchRow;
}[];

function columnMatches(
  sqlite: BetterSqlite3.Database,
  scope: string,
  path: string,
  column: string,
  expression: string,
): boolean {
  const row = sqlite
    .prepare(
      `SELECT 1 AS found FROM document_fts
       WHERE library_key = ? AND path = ? AND document_fts MATCH ?
       LIMIT 1`,
    )
    .get(scope, path, `${column} : (${expression})`);
  return row !== undefined;
}

function hitOf(
  sqlite: BetterSqlite3.Database,
  scope: string,
  row: SearchRow,
  expression: string,
  fallback: string,
): { where: DocumentHitPlace; snippet: string } {
  for (const entry of hitColumns) {
    const matches =
      columnMatches(sqlite, scope, row.path, entry.column, expression) ||
      (fallback !== expression &&
        columnMatches(sqlite, scope, row.path, entry.column, fallback));
    if (matches) {
      return {
        where: entry.where,
        snippet: String(row[entry.snippet]).trim(),
      };
    }
  }
  return { where: "name", snippet: row.name_snippet.trim() };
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
    stage: row.stage,
    problem: row.problem,
    position: null,
    noteCount: row.note_count,
    hit,
    people: [],
    classifiedBy: null,
    title: null,
    addedBy: null,
  };
}

const searchQuery = `SELECT document_fts.path AS path,
    snippet(document_fts, 2, '', '', '…', 16) AS name_snippet,
    snippet(document_fts, 3, '', '', '…', 16) AS data_snippet,
    snippet(document_fts, 4, '', '', '…', 16) AS notes_snippet,
    snippet(document_fts, 5, '', '', '…', 16) AS text_snippet,
    bm25(document_fts) AS score,
    document_meta.name AS name,
    document_meta.media_type AS media_type,
    document_meta.kind AS kind,
    document_meta.date AS date,
    t.status,t.stage,t.problem,
    document_meta.note_count AS note_count
  FROM document_fts
  JOIN document_meta
    ON document_meta.library_key = document_fts.library_key
   AND document_meta.path = document_fts.path
  JOIN document_text t ON t.library_key=document_meta.library_key AND t.path=document_meta.path
  WHERE document_fts MATCH ? AND document_fts.library_key = ?
  ORDER BY score,document_fts.path
  LIMIT ? OFFSET ?`;

const priorities: Record<DocumentHitPlace, number> = {
  name: 0,
  data: 1,
  notes: 2,
  text: 3,
};

function rankedSummaries(
  sqlite: BetterSqlite3.Database,
  scope: string,
  rows: SearchRow[],
  expression: string,
  fallback: string,
): DocumentSummary[] {
  return rows
    .map((row) => {
      const hit = hitOf(sqlite, scope, row, expression, fallback);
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
  offset = 0,
): DocumentSummary[] {
  ensureDocumentTables(db);
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const scope = libraryKey(target);
  const sqlite = sqliteOf(db);
  const andExpression = matchExpression(terms, "AND");
  const orExpression = matchExpression(terms, "OR");
  const select = sqlite.prepare(searchQuery);
  let expression = andExpression;
  let raw = select.all(andExpression, scope, limit, offset);
  if (
    raw.length === 0 &&
    terms.length > 1 &&
    (offset === 0 || !select.get(andExpression, scope, 1, 0))
  ) {
    expression = orExpression;
    raw = select.all(orExpression, scope, limit, offset);
  }
  const rows = z.array(searchRowSchema).parse(raw);
  return rankedSummaries(sqlite, scope, rows, expression, orExpression);
}

/**
 * Files marked read whose agent reading never happened (no type noted): left by a
 * server where no agent could read them, before D-305 told the two apart.
 */
export function unanalyzedDocuments(
  db: Database,
): { libraryKey: string; path: string }[] {
  return sqliteOf(db)
    .prepare(
      `SELECT t.library_key AS libraryKey, t.path AS path
         FROM document_text t
         JOIN document_meta m ON m.library_key = t.library_key AND m.path = t.path
        WHERE t.stage = 'done' AND m.kind IS NULL`,
    )
    .all() as { libraryKey: string; path: string }[];
}
