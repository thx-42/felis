import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { createPricing, pricingFrom } from "./pricing.ts";

const catalog = {
  anthropic: {
    models: {
      "claude-sonnet-4": { cost: { input: 3, output: 15 }, name: "ignored" },
      "claude-bad-cost": { cost: { input: "bad", output: 5 } },
      "claude-haiku-4": { cost: { input: 0.8, output: 4 } },
      "claude-no-cost": {},
    },
  },
  openrouter: {
    models: {
      "anthropic/claude-opus-4": { cost: { input: 15, output: 75 } },
      "claude-sonnet-4": { cost: { input: 99, output: 99 } },
    },
  },
  "first-no-cost": { models: { shared: {} } },
  "second-with-cost": { models: { shared: { cost: { input: 1, output: 2 } } } },
  broken: null,
};

test("matches exact model ids, then the suffix after the last slash, ignoring case", () => {
  const pricing = pricingFrom(catalog);
  expect(pricing.priceOf("claude-sonnet-4")).toEqual({ input: 3, output: 15 });
  expect(pricing.priceOf("CLAUDE-SONNET-4")).toEqual({ input: 3, output: 15 });
  expect(pricing.priceOf("anthropic/claude-opus-4")).toEqual({
    input: 15,
    output: 75,
  });
  expect(pricing.priceOf("openrouter/anthropic/CLAUDE-HAIKU-4")).toEqual({
    input: 0.8,
    output: 4,
  });
  expect(pricing.priceOf("shared")).toEqual({ input: 1, output: 2 });
  expect(pricing.priceOf("claude-bad-cost")).toBeNull();
  expect(pricing.priceOf("claude-no-cost")).toBeNull();
  expect(pricing.priceOf("unknown-model")).toBeNull();
});

test("writes the catalogue cache and reads it back without the network", async () => {
  const dir = await mkdtemp(join(tmpdir(), "felis-pricing-"));
  try {
    let calls = 0;
    const fetcher: typeof fetch = async (input, init) => {
      calls += 1;
      expect(String(input)).toBe("https://models.dev/api.json");
      expect(new Headers(init?.headers).get("user-agent")).toBe("felis");
      return new Response(JSON.stringify(catalog), { status: 200 });
    };
    const pricing = createPricing({ dataDir: dir, fetch: fetcher });
    await vi.waitFor(() =>
      expect(pricing.priceOf("claude-sonnet-4")).toEqual({
        input: 3,
        output: 15,
      }),
    );
    expect(calls).toBe(1);
    const cached: unknown = JSON.parse(
      await readFile(join(dir, "models-dev.json"), "utf8"),
    );
    expect(pricingFrom(cached).priceOf("claude-haiku-4")).toEqual({
      input: 0.8,
      output: 4,
    });

    const offline: typeof fetch = async () => {
      throw new Error("network down");
    };
    const reread = createPricing({ dataDir: dir, fetch: offline });
    await vi.waitFor(() =>
      expect(reread.priceOf("claude-haiku-4")).toEqual({
        input: 0.8,
        output: 4,
      }),
    );
    expect(calls).toBe(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("keeps the old cache and warns when refreshing fails", async () => {
  const dir = await mkdtemp(join(tmpdir(), "felis-pricing-"));
  try {
    const fetcher: typeof fetch = async () =>
      new Response(JSON.stringify(catalog), { status: 200 });
    const first = createPricing({ dataDir: dir, fetch: fetcher });
    await vi.waitFor(() =>
      expect(first.priceOf("claude-haiku-4")).not.toBeNull(),
    );

    const lines: string[] = [];
    const logger = pino(
      { level: "warn" },
      {
        write: (line: string) => {
          lines.push(line);
        },
      },
    );
    const future = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const offline = createPricing({
      dataDir: dir,
      fetch: async () => {
        throw new Error("network down");
      },
      now: future,
      logger,
    });
    await vi.waitFor(() =>
      expect(offline.priceOf("claude-sonnet-4")).toEqual({
        input: 3,
        output: 15,
      }),
    );
    await vi.waitFor(() => expect(lines.length).toBeGreaterThan(0));
    expect(lines.join("")).toContain("models.dev");
    expect(offline.priceOf("claude-sonnet-4")).toEqual({
      input: 3,
      output: 15,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a server that keeps running downloads the prices again after a day", async () => {
  const dir = await mkdtemp(join(tmpdir(), "felis-pricing-"));
  try {
    let at = new Date();
    let price = 3;
    const fetcher: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          anthropic: {
            models: {
              "claude-sonnet-4": { cost: { input: price, output: 15 } },
            },
          },
        }),
      );
    const pricing = createPricing({
      dataDir: dir,
      fetch: fetcher,
      now: () => at,
    });
    await vi.waitFor(() =>
      expect(pricing.priceOf("claude-sonnet-4")?.input).toBe(3),
    );
    price = 4;
    at = new Date(Date.now() + 25 * 60 * 60 * 1000);
    await vi.waitFor(() =>
      expect(pricing.priceOf("claude-sonnet-4")?.input).toBe(4),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
