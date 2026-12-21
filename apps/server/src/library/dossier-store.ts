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
import { referenceKey } from "./dossier-keys.ts";
import { type LibraryTarget, libraryKey } from "./note-file.ts";

function contains(proof: string, field: string) {
  const key = fold(field);
  return !!key && ` ${fold(proof)} `.includes(` ${key} `);
}

const financialSigns = {
  invoice: /\b(?:facture|invoice|rechnung|factura)\b|請求書|发票/u,
  credit: /\b(?:avoir|credit note|gutschrift|abono)\b|贷项|返金/u,
  payment:
    /\b(?:reglement|paye|payee|paid|settled|bezahlt|pagado|pagada|virement execute|payment received)\b|支払済|已支付/u,
};

function supportsKind(kind: DossierEvent["kind"], proof: string) {
  if (kind !== "invoice" && kind !== "payment" && kind !== "credit")
    return true;
  const words = fold(proof);
  if (!financialSigns[kind].test(words)) return false;
  if (kind === "invoice") return !financialSigns.credit.test(words);
  if (kind === "credit") return true;
  return !/\b(?:non|pas|not|unpaid|impaye|refuse|rejete|annule|prevu|attente|pending|failed|refunded|echeance|conditions|mode|due|rejected|cancelled|a payer|nicht|no)\b|未支付|未払/u.test(
    words,
  );
}

function priceIn(proof: string, amount: number, currency: string) {
  const digits =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const factor = 10n ** BigInt(digits);
  const units = String(BigInt(amount) / factor);
  const fraction = BigInt(amount) % factor;
  const prices = new Set<string>();
  for (const separator of ["", " ", ",", "."]) {
    const whole = units.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
    if (!fraction) prices.add(whole);
    if (digits)
      for (const decimal of [",", "."])
        if (decimal !== separator)
          prices.add(
            `${whole}${decimal}${String(fraction).padStart(digits, "0")}`,
          );
  }
  const code =
    currency === "EUR"
      ? "(?:EUR|€)"
      : currency === "GBP"
        ? "(?:GBP|£)"
        : currency;
  const price = [...prices]
    .map((value) => value.replaceAll(".", "\\."))
    .join("|");
  const normalized = proof.replace(/(?<=\d) (?=\d{3}(?: |[.,]))/gu, "");
  return new RegExp(
    `(?:^|[^0-9.,-])(?:${price}) ?${code}(?![a-z])|(?<![a-z])${code} ?(?:${price})(?![0-9.,])`,
    "i",
  ).test(normalized);
}

export function checked(input: DossierEvent, text: string) {
  const clean = (s: string) => s.replace(/\s+/gu, " ").trim().toLowerCase();
  const proof = clean(input.evidence);
  if (
    !proof ||
    !clean(text).includes(proof) ||
    !supportsKind(input.kind, proof)
  )
    return false;
  const [y, m, d] = input.date.split("-");
  if (
    !new RegExp(
      `(?<!\\d)(?:${input.date}|0?${Number(d)}[./-]0?${Number(m)}[./-]${y})(?!\\d)`,
    ).test(proof)
  )
    return false;
  if (
    !contains(proof, input.issuer) ||
    !(
      contains(proof, input.reference) ||
      contains(proof, referenceKey(input.reference))
    )
  )
    return false;
  if (input.amountMinor === null)
    return !["payment", "invoice", "credit"].includes(input.kind);
  return !!input.currency && priceIn(proof, input.amountMinor, input.currency);
}

function identity(
  scope: string,
  path: string,
  item: DossierEvent,
  occurrence = 0,
) {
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
        ...(occurrence ? [occurrence] : []),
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
    const occurrences = new Map<string, Set<string>>();
    for (const item of items) {
      const base = identity(scope, path, item);
      const proofs = occurrences.get(base) ?? new Set<string>();
      if (proofs.has(item.evidence)) continue;
      const id = identity(scope, path, item, proofs.size);
      proofs.add(item.evidence);
      occurrences.set(base, proofs);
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
  ORDER BY CASE WHEN e.decision IS NOT NULL THEN 0 ELSE 1 END,
    CASE WHEN e.library_key=${key} THEN 0 ELSE 1 END,d.added_at,e.path,e.id`);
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
