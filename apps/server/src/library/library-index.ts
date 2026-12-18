import {
  type LibrarySearchHit,
  notePathSchema,
  noteTitleSchema,
} from "@felis/shared";
import type BetterSqlite3 from "better-sqlite3";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { changingLibrary } from "./library-lock.ts";
import {
  type LibraryTarget,
  libraryKey,
  listNoteFiles,
  type NoteFile,
  readNoteBody,
  titleOf,
} from "./note-file.ts";

const cachedRowSchema = z.object({
  path: z.string(),
  mtime: z.number(),
});

const hitRowSchema = z.object({
  path: notePathSchema,
  title: noteTitleSchema,
  snippet: z.string(),
});

type IndexedNote = NoteFile & { title: string; body: string };

type DatabaseWithClient = Database & { $client: BetterSqlite3.Database };

function sqliteOf(db: Database): BetterSqlite3.Database {
  return (db as DatabaseWithClient).$client;
}

function createTables(db: Database): void {
  const sqlite = sqliteOf(db);
  sqlite.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS library_fts USING fts5(
      workspace_id UNINDEXED,
      path UNINDEXED,
      title,
      body,
      tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TABLE IF NOT EXISTS library_file(
      workspace_id TEXT,
      path TEXT,
      mtime INTEGER,
      PRIMARY KEY(workspace_id, path)
    );
    CREATE TRIGGER IF NOT EXISTS library_workspace_cleanup
    AFTER DELETE ON workspace
    BEGIN
      DELETE FROM library_fts WHERE workspace_id = OLD.id;
      DELETE FROM library_file WHERE workspace_id = OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS library_agent_cleanup
    AFTER DELETE ON agent
    BEGIN
      DELETE FROM library_fts WHERE workspace_id = 'agent:' || OLD.id;
      DELETE FROM library_file WHERE workspace_id = 'agent:' || OLD.id;
    END;
  `);
}

async function readChangedNotes(
  dataDir: string,
  target: LibraryTarget,
  files: NoteFile[],
): Promise<IndexedNote[]> {
  return Promise.all(
    files.map(async (file) => ({
      ...file,
      title: titleOf(file.path),
      body: await readNoteBody(dataDir, target, file.path),
    })),
  );
}

function syncCache(
  db: Database,
  workspaceId: string,
  removed: string[],
  indexed: IndexedNote[],
): void {
  const sqlite = sqliteOf(db);
  const deleteFromFts = sqlite.prepare(
    "DELETE FROM library_fts WHERE workspace_id = ? AND path = ?",
  );
  const insertIntoFts = sqlite.prepare(
    "INSERT INTO library_fts (workspace_id, path, title, body) VALUES (?, ?, ?, ?)",
  );
  const deleteFromCache = sqlite.prepare(
    "DELETE FROM library_file WHERE workspace_id = ? AND path = ?",
  );
  const upsertCache = sqlite.prepare(
    `INSERT INTO library_file (workspace_id, path, mtime) VALUES (?, ?, ?)
     ON CONFLICT(workspace_id, path) DO UPDATE SET mtime = excluded.mtime`,
  );
  sqlite.transaction(() => {
    for (const path of removed) {
      deleteFromFts.run(workspaceId, path);
      deleteFromCache.run(workspaceId, path);
    }
    for (const note of indexed) {
      deleteFromFts.run(workspaceId, note.path);
      insertIntoFts.run(workspaceId, note.path, note.title, note.body);
      upsertCache.run(workspaceId, note.path, note.mtimeMs);
    }
  })();
}

async function synchronizeLocked(
  db: Database,
  dataDir: string,
  target: LibraryTarget,
): Promise<void> {
  createTables(db);
  const scope = libraryKey(target);
  const sqlite = sqliteOf(db);
  const cached = cachedRowSchema
    .array()
    .parse(
      sqlite
        .prepare("SELECT path, mtime FROM library_file WHERE workspace_id = ?")
        .all(scope),
    );
  const files = await listNoteFiles(dataDir, target);
  const current = new Map(files.map((file) => [file.path, file.mtimeMs]));
  const known = new Map(cached.map((row) => [row.path, row.mtime]));
  const changed = files.filter((file) => known.get(file.path) !== file.mtimeMs);
  const removed = cached
    .map((row) => row.path)
    .filter((path) => !current.has(path));
  if (changed.length === 0 && removed.length === 0) return;
  const indexed = await readChangedNotes(dataDir, target, changed);
  syncCache(db, scope, removed, indexed);
}

function synchronize(
  db: Database,
  dataDir: string,
  target: LibraryTarget,
): Promise<void> {
  return changingLibrary(dataDir, target, () =>
    synchronizeLocked(db, dataDir, target),
  );
}

/** Turns a user query into unique lower-cased words for FTS5. */
function queryTerms(query: string): string[] {
  const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.map((word) => word.toLowerCase()))];
}

function matchExpression(terms: string[], joiner: "AND" | "OR"): string {
  return terms.map((term) => `"${term}"*`).join(` ${joiner} `);
}

export async function searchNotes(
  db: Database,
  dataDir: string,
  target: LibraryTarget,
  query: string,
  limit = 20,
): Promise<LibrarySearchHit[]> {
  const size = Math.max(0, Math.trunc(limit));
  if (size === 0) return [];
  const scope = libraryKey(target);
  await synchronize(db, dataDir, target);
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const stmt = sqliteOf(db).prepare(
    `SELECT path, title, snippet(library_fts, 3, '', '', '…', 16) AS snippet
     FROM library_fts
     WHERE library_fts MATCH ? AND workspace_id = ?
     ORDER BY rank
     LIMIT ?`,
  );
  let rows = stmt.all(matchExpression(terms, "AND"), scope, size);
  if (rows.length === 0 && terms.length > 1) {
    rows = stmt.all(matchExpression(terms, "OR"), scope, size);
  }
  return hitRowSchema.array().parse(rows);
}
