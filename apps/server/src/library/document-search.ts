import {
  type DocumentHit,
  type DocumentSummary,
  documentProblemSchema,
  documentStageSchema,
  documentStatusSchema,
} from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { ensureDocumentTables, sqliteOf } from "./document-index.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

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
  stage: documentStageSchema,
  problem: documentProblemSchema.nullable(),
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
    document_text.stage AS stage,
    document_text.problem AS problem,
    document_meta.note_count AS note_count
  FROM document_fts
  JOIN document_meta
    ON document_meta.library_key = document_fts.library_key
   AND document_meta.path = document_fts.path
  JOIN document_text
    ON document_text.library_key = document_fts.library_key
   AND document_text.path = document_fts.path
  WHERE document_fts MATCH ? AND document_fts.library_key = ?
  ORDER BY score, document_fts.path
  LIMIT ? OFFSET ?`;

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
  let raw = select.all(andExpression, scope, limit, offset);
  if (
    raw.length === 0 &&
    terms.length > 1 &&
    (offset === 0 || !select.get(andExpression, scope, 1, 0))
  ) {
    raw = select.all(orExpression, scope, limit, offset);
  }
  const rows = z.array(searchRowSchema).parse(raw);
  return rankedSummaries(rows);
}
