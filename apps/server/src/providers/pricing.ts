import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Logger } from "pino";
import { z } from "zod";

export type ModelPrice = { input: number; output: number }; // $ per million tokens
export type Pricing = {
  priceOf(model: string): ModelPrice | null;
  contextOf(model: string, provider?: string): number | null;
};

const modelsUrl = "https://models.dev/api.json";
const cacheName = "models-dev.json";
const cacheMaxAgeMs = 24 * 60 * 60 * 1000;

const priceSchema = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
});

const contextSchema = z.object({
  context: z.number().int().positive(),
});

const modelSchema = z.looseObject({
  cost: z.unknown().optional(),
  limit: z.unknown().optional(),
});

const providerSchema = z.looseObject({
  models: z.record(z.string(), z.unknown()),
});

const catalogSchema = z.record(z.string(), z.unknown());

type Contexts = {
  all: Map<string, number>;
  byProvider: Map<string, Map<string, number>>;
};

function lookup<T>(values: Map<string, T>, model: string): T | null {
  const exact = values.get(model.toLowerCase());
  if (exact !== undefined) return exact;
  const slash = model.lastIndexOf("/");
  if (slash < 0) return null;
  return values.get(model.slice(slash + 1).toLowerCase()) ?? null;
}

function pricingOf(
  prices: Map<string, ModelPrice>,
  contexts: Contexts,
): Pricing {
  return {
    priceOf(model) {
      return lookup(prices, model);
    },
    contextOf(model, provider) {
      if (provider !== undefined) {
        const providerContexts = contexts.byProvider.get(
          provider.toLowerCase(),
        );
        if (providerContexts) {
          const found = lookup(providerContexts, model);
          if (found !== null) return found;
        }
      }
      return lookup(contexts.all, model);
    },
  };
}

/** Builds a Pricing from a models.dev api.json body already parsed (for tests and the cache). */
export function pricingFrom(catalog: unknown): Pricing {
  const prices = new Map<string, ModelPrice>();
  const contexts: Contexts = { all: new Map(), byProvider: new Map() };
  const parsed = catalogSchema.safeParse(catalog);
  if (!parsed.success) return pricingOf(prices, contexts);
  for (const [providerId, providerEntry] of Object.entries(parsed.data)) {
    const source = providerSchema.safeParse(providerEntry);
    if (!source.success) continue;
    const providerContexts = new Map<string, number>();
    for (const [modelId, modelEntry] of Object.entries(source.data.models)) {
      const model = modelSchema.safeParse(modelEntry);
      if (!model.success) continue;
      const key = modelId.toLowerCase();
      const price = priceSchema.safeParse(model.data.cost);
      if (price.success && !prices.has(key)) prices.set(key, price.data);
      const limit = contextSchema.safeParse(model.data.limit);
      if (!limit.success) continue;
      providerContexts.set(key, limit.data.context);
      if (!contexts.all.has(key)) contexts.all.set(key, limit.data.context);
    }
    if (providerContexts.size > 0) {
      contexts.byProvider.set(providerId.toLowerCase(), providerContexts);
    }
  }
  return pricingOf(prices, contexts);
}

async function readCache(
  file: string,
): Promise<{ text: string; mtimeMs: number } | null> {
  try {
    const [text, info] = await Promise.all([
      readFile(file, "utf8"),
      stat(file),
    ]);
    return { text, mtimeMs: info.mtimeMs };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function download(fetcher: typeof fetch, file: string): Promise<unknown> {
  const response = await fetcher(modelsUrl, {
    headers: { "user-agent": "felis" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`models.dev answered ${response.status}`);
  const body: unknown = await response.json();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(body));
  return body;
}

type RefreshDeps = {
  file: string;
  fetcher: typeof fetch;
  now: () => Date;
  logger: Logger | undefined;
  apply: (pricing: Pricing) => void;
};

async function refreshPrices(deps: RefreshDeps): Promise<void> {
  const { file, fetcher, now, logger, apply } = deps;
  let fresh = false;
  let cached: { text: string; mtimeMs: number } | null = null;
  try {
    cached = await readCache(file);
  } catch (error) {
    logger?.warn({ err: error, file }, "Failed to read cached model prices");
  }
  if (cached) {
    try {
      apply(pricingFrom(JSON.parse(cached.text)));
      fresh = now().getTime() - cached.mtimeMs <= cacheMaxAgeMs;
    } catch (error) {
      logger?.warn({ err: error, file }, "Invalid cached model prices");
    }
  }
  if (fresh) return;
  try {
    apply(pricingFrom(await download(fetcher, file)));
  } catch (error) {
    logger?.warn(
      { err: error, url: modelsUrl },
      "Failed to download model prices",
    );
  }
}

/** Prices load at startup, then again once a day when they are next asked for. */
export function createPricing(options: {
  dataDir: string;
  fetch?: typeof fetch;
  now?: () => Date;
  logger?: Logger;
}): Pricing {
  const now = options.now ?? (() => new Date());
  let current = pricingFrom({});
  let checkedAt = now().getTime();
  const refresh = () =>
    void refreshPrices({
      file: join(options.dataDir, cacheName),
      fetcher: options.fetch ?? fetch,
      now,
      logger: options.logger,
      apply: (loaded) => {
        current = loaded;
      },
    });
  refresh();
  const ensureFresh = () => {
    if (now().getTime() - checkedAt > cacheMaxAgeMs) {
      checkedAt = now().getTime();
      refresh();
    }
  };
  return {
    priceOf(model) {
      ensureFresh();
      return current.priceOf(model);
    },
    contextOf(model, provider) {
      ensureFresh();
      return current.contextOf(model, provider);
    },
  };
}
