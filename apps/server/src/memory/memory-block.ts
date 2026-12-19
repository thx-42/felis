import type { Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";
import type { MemoryRow } from "./memory-store.ts";

/** Budgets of what enters the prompt, in estimated tokens (D-092). */
export const budgets = {
  shared: 2000,
  own: 1000,
  person: 600,
  search: 800,
};

const charsPerToken = 4;

export const tokensOf = (text: string) =>
  Math.ceil(text.length / charsPerToken);

export const isExpired = (row: Pick<MemoryRow, "expiresAt">, now: Date) =>
  row.expiresAt !== null && row.expiresAt <= now;

const first = (row: MemoryRow) =>
  row.pinned || row.type === "permanent" ? 1 : 0;

/**
 * The memories that enter a prompt: permanent and pinned ones first, then the
 * most recent, as long as the budget holds. Expired ones never do. A memory
 * costs its whole line as written in the prompt, id and marks included.
 */
export function injected(
  rows: readonly MemoryRow[],
  budget: number,
  now: Date,
  locale: Locale,
): { kept: MemoryRow[]; used: number } {
  const ordered = rows
    .filter((row) => !isExpired(row, now))
    .sort(
      (a, b) =>
        first(b) - first(a) || b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
  const kept: MemoryRow[] = [];
  let used = 0;
  for (const row of ordered) {
    // The line and its line break.
    const cost = tokensOf(`${line(row, locale)}\n`);
    if (used + cost > budget) continue;
    used += cost;
    kept.push(row);
  }
  return { kept, used };
}

/** Keeps the first results that fit the budget, in the order given. */
export function budgeted(
  rows: readonly MemoryRow[],
  budget: number,
  now: Date,
  locale: Locale,
): MemoryRow[] {
  const kept: MemoryRow[] = [];
  let used = 0;
  for (const row of rows) {
    if (isExpired(row, now)) continue;
    const cost = tokensOf(`${line(row, locale)}\n`);
    if (used + cost > budget) continue;
    used += cost;
    kept.push(row);
  }
  return kept;
}

/** One memory as the agent reads it, with its id so it can correct it. */
export function line(row: MemoryRow, locale: Locale): string {
  const marks = [
    row.type === "inferred"
      ? translate(
          locale,
          `runs:memory.confidence.${row.confidence ?? "likely"}`,
        )
      : translate(locale, `runs:memory.type.${row.type}`),
    row.expiresAt
      ? translate(locale, "runs:memory.until", {
          date: row.expiresAt.toISOString().slice(0, 10),
        })
      : "",
    row.platform && row.platformOnly
      ? translate(locale, "runs:memory.platformOnly", {
          platform: row.platform,
        })
      : row.platform && row.platform !== "felis"
        ? translate(locale, "runs:memory.fromPlatform", {
            platform: row.platform,
          })
        : "",
  ].filter(Boolean);
  const safe = row.text.replaceAll("<", "‹").replaceAll(">", "›");
  return `- [${row.id}] (${marks.join(", ")}) ${safe}`;
}
