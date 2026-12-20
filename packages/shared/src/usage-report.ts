import { z } from "zod";
import { providerPresetSchema } from "./provider.ts";

export const usageRangeSchema = z.enum(["7d", "30d", "month", "year"]);

export const usageReportSchema = z.object({
  range: usageRangeSchema,
  /** The workspace's time zone: days, months and the heatmap's hours are read on its clock. */
  timezone: z.string(),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  /** Tokens and API value of the whole period. cost is null when no model has a price. */
  totals: z.object({
    tokens: z.int().nonnegative(),
    inputTokens: z.int().nonnegative(),
    outputTokens: z.int().nonnegative(),
    cost: z.number().nonnegative().nullable(),
    runs: z.int().nonnegative(),
  }),
  /** Same totals for the period just before, of the same length (for "+18 %"). */
  previousTokens: z.int().nonnegative(),
  /** What was really paid over the period: subscriptions' monthlyPrice (prorated to the period's days for 7d/30d, times months for year) plus API keys' cost. A subscription shared between spaces counts only the share of its tokens used here. null when a subscription has no monthlyPrice. */
  paid: z.number().nonnegative().nullable(),
  providers: z.array(
    z.object({
      providerId: z.string(),
      name: z.string(),
      preset: providerPresetSchema,
      subscription: z.boolean(),
      tokens: z.int().nonnegative(),
      cost: z.number().nonnegative().nullable(),
      monthlyPrice: z.number().nonnegative().nullable(),
    }),
  ),
  /** One bucket per day (7d, 30d, month) or per month (year), oldest first, every bucket present even when empty. */
  buckets: z.array(
    z.object({
      start: z.iso.datetime(),
      byProvider: z.record(
        z.string(),
        z.object({
          tokens: z.int().nonnegative(),
          cost: z.number().nonnegative(),
        }),
      ),
    }),
  ),
  models: z.array(
    z.object({
      model: z.string(),
      providerId: z.string(),
      tokens: z.int().nonnegative(),
      cost: z.number().nonnegative().nullable(),
    }),
  ),
  agents: z.array(
    z.object({
      memberId: z.string(),
      tokens: z.int().nonnegative(),
      cost: z.number().nonnegative().nullable(),
      topModel: z.string(),
    }),
  ),
  /** Tokens of delegations (provider_usage rows), shown as "Sous-agents". */
  subAgents: z.object({
    tokens: z.int().nonnegative(),
    cost: z.number().nonnegative().nullable(),
  }),
  /** The human member who asked; null = the agents' own initiatives. A former member keeps an id no member has. */
  people: z.array(
    z.object({
      memberId: z.string().nullable(),
      tokens: z.int().nonnegative(),
      cost: z.number().nonnegative().nullable(),
    }),
  ),
  /** heat[weekday 0=Monday..6][hour 0..23]: tokens, by run start, in the server's local time. */
  heat: z.array(z.array(z.int().nonnegative()).length(24)).length(7),
});

export type UsageRange = z.infer<typeof usageRangeSchema>;
export type UsageReport = z.infer<typeof usageReportSchema>;
