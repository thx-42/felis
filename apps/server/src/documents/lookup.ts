import { type Entity, entitySchema } from "@felis/shared";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { fold } from "./entities.ts";

const searchable = new Set(["reference", "company", "name"]);

export function indexTerms(
  db: Database,
  scope: string,
  path: string,
  values: Entity[],
) {
  const keys = new Set<string>();
  for (const item of values) {
    if (item.kind === "money" || item.kind === "date") continue;
    keys.add(`${item.kind}:${item.value}`);
    if (searchable.has(item.kind)) {
      const term = fold(item.label)
        .split(" ")
        .sort((a, b) => b.length - a.length)[0];
      if (term) keys.add(`word:${term}`);
    }
  }
  db.run(
    sql`DELETE FROM document_lookup WHERE library_key=${scope} AND path=${path}`,
  );
  db.run(sql`INSERT INTO document_lookup(library_key,path,term)
    SELECT ${scope},${path},value FROM json_each(${JSON.stringify([...keys])})`);
}

const hit = z.object({
  path: z.string(),
  entities: z
    .string()
    .transform((s) => entitySchema.array().parse(JSON.parse(s))),
});

export function relatedFiles(
  db: Database,
  scope: string,
  path: string,
  text: string,
) {
  const words = [...new Set(fold(text).split(" "))].map((w) => `word:${w}`);
  const rows = db.all(sql`WITH terms(term) AS (
    SELECT term FROM document_lookup WHERE library_key=${scope} AND path=${path}
    UNION SELECT value FROM json_each(${JSON.stringify(words)})
  ), candidates AS (
    SELECT l.path, sum(CASE WHEN l.term LIKE 'word:%' THEN 1 ELSE 10 END) AS score
    FROM terms t JOIN document_lookup l ON l.library_key=${scope} AND l.term=t.term
    WHERE l.path != ${path} GROUP BY l.path ORDER BY score DESC,l.path LIMIT 64
  )
  SELECT d.path,d.entities FROM candidates c JOIN document_entities d
    ON d.library_key=${scope} AND d.path=c.path
  UNION ALL SELECT path,entities FROM document_entities WHERE library_key=${scope} AND path=${path}`);
  return new Map(
    hit
      .array()
      .parse(rows)
      .map((r) => [r.path, r.entities]),
  );
}
