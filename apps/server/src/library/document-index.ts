import type BetterSqlite3 from "better-sqlite3";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { documentText } from "../db/schema.ts";
import { type StoredDocument, storedDocumentOf } from "./document-note.ts";
import { indexEntities } from "./knowledge-index.ts";
import {
  type LibraryTarget,
  libraryKey,
  libraryRoot,
  type NoteContent,
  serializeNoteContent,
  writeNoteContent,
} from "./note-file.ts";

type DatabaseWithClient = Database & { $client: BetterSqlite3.Database };

export function sqliteOf(db: Database): BetterSqlite3.Database {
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
      title TEXT,
      added_by TEXT,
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
    ["indexed_at", "INTEGER"],
    ["classified_by", "TEXT"],
    ["fts_rowid", "INTEGER"],
    ["title", "TEXT"],
    ["added_by", "TEXT"],
  ]) {
    if (cols.some((col) => col.name === name)) continue;
    sqliteOf(db).exec(`
      ALTER TABLE document_meta ADD COLUMN ${name} ${type};
      UPDATE document_meta SET indexed_at = NULL;
    `);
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
  for (const table of [
    "document_meta",
    "document_person",
    "document_text",
    // What a long file's first parts said, when its reading stopped midway.
    "reading_part",
  ]) {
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
  // Found by its readable title as well as its file name.
  const nameText = [doc.title, doc.name].filter(Boolean).join("\n");
  const text = row?.text ?? "";
  sqlite.transaction(() => {
    if (row) indexEntities(db, scope, doc, text);
    removeFromSearch(sqlite, scope, doc.path);
    const { lastInsertRowid } = sqlite
      .prepare(
        `INSERT INTO document_fts
           (library_key, path, name, data, notes, text)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(scope, doc.path, nameText, dataText, notesText, text);
    sqlite
      .prepare(
        `INSERT INTO document_meta
           (library_key, path, name, media_type, kind, date, status, note_count, classified_by, indexed_at, fts_rowid, title, added_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(library_key, path) DO UPDATE SET
           name = excluded.name,
           media_type = excluded.media_type,
           kind = excluded.kind,
           date = excluded.date,
           status = excluded.status,
           note_count = excluded.note_count,
           classified_by = excluded.classified_by,
           indexed_at = excluded.indexed_at,
           fts_rowid = excluded.fts_rowid,
           title = excluded.title,
           added_by = excluded.added_by`,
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
        doc.title,
        doc.addedBy,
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
