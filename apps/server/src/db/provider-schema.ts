import type { AiSettings } from "@felis/shared";
import {
  type AnySQLiteColumn,
  integer,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
// Only read inside references(): the cycle with schema.ts is harmless.
import { workspace } from "./schema.ts";

export const provider = sqliteTable("provider", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  preset: text("preset").notNull(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  // Null for a ChatGPT subscription, whose login lives in its own folder (D-041).
  apiKeyRef: text("api_key_ref"),
  /** The account of someone's own space this one borrows (D-213). */
  lentFromId: text("lent_from_id").references(
    (): AnySQLiteColumn => provider.id,
    { onDelete: "cascade" },
  ),
  /** A lent account serves its owner alone. */
  ownerOnly: integer("owner_only", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Tokens a calendar month may use; null means no cap (D-138). */
  monthlyTokenCap: integer("monthly_token_cap"),
  /** Dollars per million tokens, for an estimate only; null when unknown. */
  inputPricePerMillion: real("input_price_per_million"),
  outputPricePerMillion: real("output_price_per_million"),
  /** What a subscription costs a month, in dollars, to weigh it against its API value. */
  monthlyPrice: real("monthly_price"),
});

/**
 * Tokens a provider used outside a run of its own: delegations to a
 * sub-agent and calls without tools. They count in the monthly cap (D-159).
 */
export const providerSideUsage = sqliteTable("provider_usage", {
  id: text("id").primaryKey(),
  providerId: text("provider_id")
    .notNull()
    .references(() => provider.id, { onDelete: "cascade" }),
  /** What its tokens are priced by; null for those counted before it was kept. */
  model: text("model"),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  at: integer("at", { mode: "timestamp_ms" }).notNull(),
});

/** How a space spends its accounts: relays, defaults, what each agent may use. */
export const workspaceAi = sqliteTable("workspace_ai", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspace.id, { onDelete: "cascade" }),
  settings: text("settings_json", { mode: "json" })
    .$type<AiSettings>()
    .notNull(),
  /** When its keepers were last told that the month's cap is near. */
  nearToldAt: integer("near_told_at", { mode: "timestamp_ms" }),
});
