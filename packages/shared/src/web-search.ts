import { z } from "zod";

/** The search services an agent can search the web through (D-275). */
export const webSearchProviders = [
  "exa",
  "tavily",
  "firecrawl",
  "parallel",
  "tinyfish",
] as const;

export const webSearchProviderSchema = z.enum(webSearchProviders);
export type WebSearchProvider = z.infer<typeof webSearchProviderSchema>;

/** A workspace's key for one search service; its value stays in the vault. */
export const webSearchKeySchema = z.object({
  id: z.string(),
  provider: webSearchProviderSchema,
  createdAt: z.number(),
});

export const webSearchKeysSchema = z.object({
  keys: z.array(webSearchKeySchema),
  /** Whether the reader may add or remove keys. */
  canEdit: z.boolean(),
});

export const createWebSearchKeySchema = z.strictObject({
  provider: webSearchProviderSchema,
  apiKey: z.string().trim().min(8).max(500),
});

export type WebSearchKey = z.infer<typeof webSearchKeySchema>;
export type WebSearchKeys = z.infer<typeof webSearchKeysSchema>;
export type CreateWebSearchKey = z.infer<typeof createWebSearchKeySchema>;
