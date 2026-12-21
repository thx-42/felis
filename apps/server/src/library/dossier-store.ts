import { createHash } from "node:crypto";
import {
  type DossierEntry,
  type DossierEvent,
  dossierEventSchema,
} from "@felis/shared";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { documentText, dossierEvent as event } from "../db/schema.ts";
import { fold } from "../documents/entities.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { type DocScope, mayOpenDocument } from "./doc-scope.ts";
import type { DocumentDeps } from "./document-reading-store.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

function contains(proof: string, field: string) {
  const key = fold(field);
  return !!key && ` ${fold(proof)} `.includes(` ${key} `);
}

function checked(input: DossierEvent, text: string) {
  const clean = (s: string) => s.replace(/\s+/gu, " ").trim().toLowerCase();
  const proof = clean(input.evidence);
  if (!proof || !clean(text).includes(proof)) return false;
  const [y, m, d] = input.date.split("-");
  if (
    ![input.date, `${d}/${m}/${y}`, `${d}.${m}.${y}`, `${d}-${m}-${y}`].some(
      (date) => proof.includes(date),
    )
  )
    return false;
  if (!contains(proof, input.reference) || !contains(proof, input.issuer))
    return false;
  if (input.amountMinor === null)
    return !["payment", "invoice", "credit"].includes(input.kind);
  if (!input.currency) return false;
  const digits =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency: input.currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const amount = BigInt(input.amountMinor);
  const factor = 10n ** BigInt(digits);
  const units = amount / factor;
  const fraction = (amount % factor).toString().padStart(digits, "0");
  const grouped = String(units).replace(/\B(?=(\d{3})+(?!\d))/g, " ?");
  const price = digits ? `${grouped}[.,]${fraction}` : grouped;
  const currency = input.currency === "EUR" ? "(?:EUR|€)" : input.currency;
  return new RegExp(`(?:^|[^0-9.,-])${price} ?${currency}(?![a-z])`, "i").test(
    proof.replace(/(?<=\d) (?=\d{3}(?: |[.,]))/gu, ""),
  );
}

function identity(scope: string, path: string, item: DossierEvent) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        scope,
        path,
        item.kind,
        fold(item.issuer),
        fold(item.reference),
        item.date,
        item.amountMinor,
        item.currency,
      ]),
    )
    .digest("hex");
}

export function recordEvents(
  db: Database,
  scope: string,
  path: string,
  items: DossierEvent[],
  text: string,
) {
  const threshold = scope.startsWith("agent:")
    ? 100
    : libraryThreshold(db, scope.replace(/^feed:/, ""));
  db.transaction(() => {
    db.run(
      sql`DELETE FROM reading_part WHERE library_key=${scope} AND path=${path}`,
    );
    const source = and(eq(event.libraryKey, scope), eq(event.path, path));
    db.delete(event)
      .where(and(source, isNull(event.decision)))
      .run();
    const seen = new Set(
      db
        .select({ id: event.id })
        .from(event)
        .where(source)
        .all()
        .map((row) => row.id),
    );
    for (const item of items) {
      const id = identity(scope, path, item);
      if (seen.has(id)) continue;
      seen.add(id);
      db.insert(event)
        .values({
          id,
          libraryKey: scope,
          path,
          payload: item,
          confirmed: item.confidence >= threshold && checked(item, text),
          observedAt: new Date(),
        })
        .run();
    }
    db.update(documentText)
      .set({ revision: sql`${documentText.revision}+1` })
      .where(
        and(eq(documentText.libraryKey, scope), eq(documentText.path, path)),
      )
      .run();
  });
}

export async function visibleEvents(
  where: DocumentDeps & { target: LibraryTarget },
  scope: DocScope,
  knownAt?: string,
  feedOnly = false,
) {
  const key = libraryKey(where.target);
  const keys = feedOnly
    ? [`feed:${key}`]
    : scope === "all" && !key.startsWith("agent:")
      ? [key, `feed:${key}`]
      : [key];
  const visible = sql`SELECT value FROM json_each(${JSON.stringify(keys)})`;
  const source = knownAt
    ? sql`(SELECT * FROM (
    SELECT *,row_number() OVER (PARTITION BY id ORDER BY seq DESC) AS position
    FROM dossier_history WHERE library_key IN (${visible}) AND recorded_at<=${Date.parse(`${knownAt}T23:59:59.999Z`)}
  ) WHERE position=1)`
    : sql`dossier_event`;
  const rows = where.db.all<{
    id: string;
    path: string;
    payload: string;
    confirmed: number;
    decision: string | null;
    hash: string | null;
  }>(sql`
  SELECT e.id,e.path,e.payload,e.confirmed,e.decision,d.fingerprint AS hash
  FROM ${source} e JOIN document_text d USING(library_key,path)
  WHERE e.library_key IN (${visible})
  ORDER BY CASE WHEN e.library_key=${key} THEN 0 ELSE 1 END,d.added_at,e.path,e.id`);
  const entries: DossierEntry[] = [];
  const sources = new Map<string, string>();
  const access = new Map<string, boolean>();
  for (const row of rows) {
    const { hash } = row;
    if (!access.has(row.path))
      access.set(row.path, await mayOpenDocument(where, scope, row.path));
    if (!access.get(row.path)) continue;
    if (hash) {
      if (!sources.has(hash)) sources.set(hash, row.path);
      if (sources.get(hash) !== row.path) continue;
    }
    if (row.decision === "reject") continue;
    entries.push({
      ...dossierEventSchema.parse(JSON.parse(row.payload)),
      id: row.id,
      path: row.path,
      confirmed: row.confirmed === 1,
    });
  }
  return entries;
}

// Reuse only raw observations on identical feed text. Reviews belong to their own source.
export function priorObservations(
  db: Database,
  key: string,
  row: typeof documentText.$inferSelect,
) {
  if (!row.fingerprint) return;
  const match = db.get<{ path: string }>(sql`SELECT path FROM document_text
 WHERE library_key=${key} AND fingerprint=${row.fingerprint} AND status='read' AND revision>0 AND text=${row.text} LIMIT 1`);
  if (!match) return;
  return db
    .all<{ payload: string }>(sql`SELECT payload FROM (
 SELECT payload, decision, row_number() OVER (PARTITION BY id ORDER BY seq DESC) AS position
 FROM dossier_history WHERE library_key=${key} AND path=${match.path} AND decision IS NULL
 ) WHERE position=1`)
    .map((r) => dossierEventSchema.parse(JSON.parse(r.payload)));
}
