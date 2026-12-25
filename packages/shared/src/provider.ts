import { z } from "zod";

/** Providers reached with an API key, through the Vercel AI SDK. */
export const apiKeyPresetSchema = z.enum([
  "opencode-go",
  "deepseek",
  "openai",
  "anthropic",
  "openrouter",
  "inception",
  "openai-compatible",
  /** Voice only: dictation and reading aloud (D-200). */
  "elevenlabs",
]);

/**
 * Providers reached through their own CLI: a subscription (D-040, D-041), or
 * the free models OpenCode keeps for its own program (D-410).
 */
export const subscriptionPresetSchema = z.enum([
  "chatgpt",
  "claude",
  "opencode-free",
]);

export const providerPresetSchema = z.enum([
  ...apiKeyPresetSchema.options,
  ...subscriptionPresetSchema.options,
]);

export const providerNameSchema = z.string().regex(/^[a-z][a-z0-9-]{1,31}$/);

const baseUrlSchema = z.url({ protocol: /^https?$/ });

export const createProviderSchema = z
  .strictObject({
    preset: apiKeyPresetSchema,
    name: providerNameSchema.optional(),
    baseUrl: baseUrlSchema.optional(),
    apiKey: z.string().min(1).max(500),
  })
  .superRefine((value, context) => {
    if (value.preset === "openai-compatible" && !value.baseUrl) {
      context.addIssue({
        code: "custom",
        path: ["baseUrl"],
        message: "required for openai-compatible",
      });
    }
    if (value.preset !== "openai-compatible" && value.baseUrl) {
      context.addIssue({
        code: "custom",
        path: ["baseUrl"],
        message: "only allowed for openai-compatible",
      });
    }
  });

export const providerSchema = z.strictObject({
  id: z.string(),
  preset: providerPresetSchema,
  name: providerNameSchema,
  baseUrl: z.string(),
  /** Vault reference; null for ChatGPT, whose login lives in its own folder. */
  apiKeyRef: z.string().nullable(),
  /** Set when it borrows an account of someone's own space. */
  lent: z
    .strictObject({
      sourceId: z.string(),
      ownerName: z.string(),
      /** The reader is the account's owner. */
      mine: z.boolean(),
      ownerOnly: z.boolean(),
    })
    .optional(),
});

export const lendProviderSchema = z.strictObject({
  /** An account of the caller's own space. */
  providerId: z.string().min(1),
  ownerOnly: z.boolean(),
});

export const updateLentProviderSchema = z.strictObject({
  ownerOnly: z.boolean(),
});

export const providerModelsSchema = z.object({ models: z.array(z.string()) });

export const providerTestSchema = z.object({
  ok: z.literal(true),
  models: z.array(z.string()),
});

export type ApiKeyPreset = z.infer<typeof apiKeyPresetSchema>;
export type SubscriptionPreset = z.infer<typeof subscriptionPresetSchema>;
export type ProviderPreset = z.infer<typeof providerPresetSchema>;
export type CreateProvider = z.infer<typeof createProviderSchema>;
export type Provider = z.infer<typeof providerSchema>;
export type ProviderModels = z.infer<typeof providerModelsSchema>;
export type ProviderTest = z.infer<typeof providerTestSchema>;
