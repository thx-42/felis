import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Logger } from "pino";
import { z } from "zod";

export type ModelPrice = { input: number; output: number }; // $ per million tokens
export type Pricing = { priceOf(model: string): ModelPrice | null };

const modelsUrl = "https://models.dev/api.json";
const cacheName = "models-dev.json";
const cacheMaxAgeMs = 24 * 60 * 60 * 1000;

const priceSchema = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
});

const modelSchema = z.looseObject({
  cost: priceSchema.nullish(),
});

const providerSchema = z.looseObject({
  models: z.record(z.string(), z.unknown()),
});

const catalogSchema = z.record(z.string(), z.unknown());

function pricingOf(prices: Map<string, ModelPrice>): Pricing {
  return {
    priceOf(model) {
      const exact = prices.get(model.toLowerCase());
      if (exact) return exact;
      const slash = model.lastIndexOf("/");
      if (slash < 0) return null;
      return prices.get(model.slice(slash + 1).toLowerCase()) ?? null;
    },
  };
}

/** Builds a Pricing from a models.dev api.json body already parsed (for tests and the cache). */
export function pricingFrom(catalog: unknown): Pricing {
  const prices = new Map<string, ModelPrice>();
  const parsed = catalogSchema.safeParse(catalog);
  if (!parsed.success) return pricingOf(prices);
  for (const providerEntry of Object.values(parsed.data)) {
    const source = providerSchema.safeParse(providerEntry);
    if (!source.success) continue;
    for (const [modelId, modelEntry] of Object.entries(source.data.models)) {
      const model = modelSchema.safeParse(modelEntry);
      if (!model.success || !model.data.cost) continue;
      const key = modelId.toLowerCase();
      if (prices.has(key)) continue;
      const { input, output } = model.data.cost;
      prices.set(key, { input, output });
    }
  }
  return pricingOf(prices);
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
  return {
    priceOf(model) {
      if (now().getTime() - checkedAt > cacheMaxAgeMs) {
        checkedAt = now().getTime();
        refresh();
      }
      return current.priceOf(model);
    },
  };
}
