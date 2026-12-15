import {
  type AccountLimit,
  type LimitWindow,
  providerPresetSchema,
  type SubscriptionQuotas,
} from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { member, provider } from "../db/schema.ts";
import { ownerOf, type ProviderRow } from "../providers/account.ts";
import { claudeQuotas } from "../providers/claude/quotas.ts";
import { readQuotas } from "../providers/codex/account.ts";
import type { CodexPool } from "../providers/codex/pool.ts";
import { withCodex } from "../providers/codex/with-codex.ts";
import { apiKeyRefOf } from "../providers/presets.ts";
import {
  hasRemoteLimits,
  type RemoteLimits,
  remoteLimits,
} from "../providers/remote-limits.ts";
import { monthTokens } from "../providers/token-cap.ts";
import type { createVault } from "../vault/vault.ts";

export type LimitsDeps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  codex?: CodexPool | undefined;
  logger?: Logger | undefined;
  /** Tests answer for the services themselves. */
  fetch?: typeof fetch | undefined;
};

/** A service is asked at most once a minute, however often the panel looks. */
const freshMs = 60_000;
type Asked = { at: number; limits: Promise<RemoteLimits> };

const nothing: RemoteLimits = { windows: [], balance: null };

function period(minutes: number | null): LimitWindow["period"] {
  if (minutes === null) return "total";
  if (minutes <= 360) return "fiveHours";
  return minutes <= 1440 ? "day" : "week";
}

function subscriptionWindows(quotas: SubscriptionQuotas | null): RemoteLimits {
  const windows = [quotas?.primary, quotas?.secondary].flatMap((window) =>
    window
      ? [
          {
            period: period(window.windowMinutes),
            usedPercent: Math.round(window.usedPercent),
            resetsAt: window.resetsAt,
          },
        ]
      : [],
  );
  return { windows, balance: null };
}

async function ask(deps: LimitsDeps, row: ProviderRow): Promise<RemoteLimits> {
  if (row.preset === "claude") {
    return subscriptionWindows(claudeQuotas(row.id));
  }
  if (row.preset === "chatgpt") {
    const { codex } = deps;
    if (!codex) return nothing;
    const known = codex.quotas(row.id);
    return subscriptionWindows(
      known ?? (await withCodex(codex, row.id, readQuotas)),
    );
  }
  if (!hasRemoteLimits(row.preset)) return nothing;
  const key = deps.vault.resolve(row.workspaceId, apiKeyRefOf(row));
  return remoteLimits(row.preset, key, deps.fetch);
}

/** The source of a lent provider if it still exists and this user may see it. */
function lentSource(
  db: Database,
  row: ProviderRow,
  userId: string,
): ProviderRow | undefined {
  if (row.lentFromId === null) return row;
  const source = db
    .select()
    .from(provider)
    .where(eq(provider.id, row.lentFromId))
    .get();
  if (!source) return undefined;
  const owner = ownerOf(db, source);
  if (!owner) return undefined;
  const stillThere = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(eq(member.workspaceId, row.workspaceId), eq(member.userId, owner.id)),
    )
    .get();
  if (!stillThere) return undefined;
  if (row.ownerOnly && owner.id !== userId) return undefined;
  return source;
}

/**
 * The accounts this person may see, each once with the rows that stand on it:
 * a lent account kept for its owner shows its use to its owner only.
 */
function accountsOf(db: Database, userId: string) {
  const seats = db
    .select({ id: member.workspaceId })
    .from(member)
    .where(eq(member.userId, userId))
    .all();
  const rows = db
    .select()
    .from(provider)
    .where(
      inArray(
        provider.workspaceId,
        seats.map((seat) => seat.id),
      ),
    )
    .orderBy(asc(provider.name))
    .all();
  const found = new Map<string, { source: ProviderRow; rows: ProviderRow[] }>();
  for (const row of rows) {
    // Voice services have no model allowance.
    if (row.preset === "elevenlabs") continue;
    const source = lentSource(db, row, userId);
    if (!source) continue;
    const account = found.get(source.id) ?? { source, rows: [] };
    account.rows.push(row);
    found.set(source.id, account);
  }
  return [...found.values()];
}

function capWindow(
  cap: number | null,
  tokens: number,
  now: Date,
): LimitWindow[] {
  if (cap === null || cap <= 0) return [];
  const resetsAt = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    1,
  ).toISOString();
  const usedPercent = Math.min(100, Math.round((tokens / cap) * 100));
  return [{ period: "cap", usedPercent, resetsAt }];
}

export function createLimitsReader(deps: LimitsDeps) {
  const asked = new Map<string, Asked>();

  const current = (row: ProviderRow): Promise<RemoteLimits> => {
    const last = asked.get(row.id);
    if (last && Date.now() - last.at < freshMs) return last.limits;
    const limits = ask(deps, row);
    asked.set(row.id, { at: Date.now(), limits });
    return limits;
  };

  return async (userId: string): Promise<AccountLimit[]> => {
    const now = new Date();
    return Promise.all(
      accountsOf(deps.db, userId).map(async ({ source, rows }) => {
        const tokens = rows.reduce((total, row) => {
          const used = monthTokens(deps.db, row.id, now);
          return total + used.inputTokens + used.outputTokens;
        }, 0);
        let limits = nothing;
        let unavailable = false;
        try {
          limits = await current(source);
        } catch (error) {
          unavailable = true;
          deps.logger?.warn(
            { err: error, provider: source.id, preset: source.preset },
            "an account's limits could not be read",
          );
        }
        return {
          id: source.id,
          preset: providerPresetSchema.parse(source.preset),
          name: source.name,
          windows: [
            ...limits.windows,
            ...capWindow(source.monthlyTokenCap, tokens, now),
          ],
          balance: limits.balance,
          tokens,
          unavailable,
        };
      }),
    );
  };
}
