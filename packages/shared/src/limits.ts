import { z } from "zod";

/** A workspace's resource limits (D-138); null means no limit. */
export const workspaceLimitsSchema = z.object({
  /** The memory its started projects (and their browsers) may reserve together. */
  memoryBytes: z.int().positive().nullable(),
  /** The sum of the processor caps of its started projects. */
  cpus: z.int().positive().nullable(),
  /** The hours its provider machines may run in a calendar month; left out keeps it. */
  vmHours: z.int().positive().nullable().optional(),
});

/** The limits, what the started projects take now, and whether the reader may change them. */
export const workspaceLimitsViewSchema = z.object({
  limits: workspaceLimitsSchema,
  used: z.object({
    memoryBytes: z.int().nonnegative(),
    cpus: z.int().nonnegative(),
  }),
  canEdit: z.boolean(),
});

const priceSchema = z.number().nonnegative().max(10_000).nullable();

/** A provider's monthly token cap and its price per million tokens, in dollars (D-138). */
export const providerLimitsSchema = z.object({
  monthlyTokenCap: z.int().positive().nullable(),
  inputPricePerMillion: priceSchema,
  outputPricePerMillion: priceSchema,
  /** What a subscription costs a month, in dollars; null when unknown. */
  monthlyPrice: priceSchema.optional(),
});

/** A provider's tokens this calendar month, against its cap. */
export const providerUsageSchema = providerLimitsSchema.extend({
  providerId: z.string(),
  inputTokens: z.int().nonnegative(),
  outputTokens: z.int().nonnegative(),
});

export const providerUsageListSchema = z.object({
  providers: z.array(providerUsageSchema),
  canEdit: z.boolean(),
});

export type WorkspaceLimits = z.infer<typeof workspaceLimitsSchema>;
export type WorkspaceLimitsView = z.infer<typeof workspaceLimitsViewSchema>;
export type ProviderLimits = z.infer<typeof providerLimitsSchema>;
export type ProviderUsage = z.infer<typeof providerUsageSchema>;
export type ProviderUsageList = z.infer<typeof providerUsageListSchema>;
