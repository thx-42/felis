import { setTimeout as sleep } from "node:timers/promises";
import type { WebSearchProvider } from "@felis/shared";
import { z } from "zod";
import { callSearchTool, callToolOnce, RateLimited } from "./search-mcp.ts";

export type WebResult = {
  url: string;
  title?: string | undefined;
  content?: string | undefined;
  published?: string | undefined;
};

/** One search; `key` is undefined only for Exa's free endpoint. */
export type SearchCall = {
  query: string;
  key: string | undefined;
  signal: AbortSignal;
};

/** The endpoints, replaced by local fakes in tests. */
export type SearchEndpoints = Record<WebSearchProvider, string>;

export const searchEndpoints: SearchEndpoints = {
  exa: "https://mcp.exa.ai/mcp",
  tavily: "https://api.tavily.com/search",
  firecrawl: "https://mcp.firecrawl.dev/v2/mcp",
  parallel: "https://search.parallel.ai/mcp",
  tinyfish: "https://agent.tinyfish.ai/mcp",
};

const maxResults = 8;

const bearer = (key: string | undefined): Record<string, string> =>
  key === undefined ? {} : { authorization: `Bearer ${key}` };

const known = (value: string | null | undefined) =>
  value && value !== "N/A" ? value : undefined;

/** Exa writes its results as text blocks: `Title:`, `URL:`, `Text:`… */
export function parseExaText(text: string): WebResult[] {
  return text.split(/\n\n---\n\n/).flatMap((block) => {
    const url = block.match(/^URL:\s*(.+)$/m)?.[1]?.trim();
    if (!url) return [];
    const field = (name: string) =>
      known(block.match(new RegExp(`^${name}:\\s*(.+)$`, "m"))?.[1]?.trim());
    const content = block
      .match(/^(?:Highlights|Text):\s*\n?([\s\S]*)$/m)?.[1]
      ?.trim();
    return [
      {
        url,
        title: field("Title"),
        published: field("Published"),
        content: content || undefined,
      },
    ];
  });
}

/**
 * Exa's free quota is shared by everyone and refuses in bursts: a refusal
 * comes back in a fraction of a second, so waiting a little then trying
 * again usually gets through (within the search's 25 s).
 */
const exaRetryDelays = [500, 1000, 2000, 4000, 8000];

async function exa(url: string, call: SearchCall): Promise<WebResult[]> {
  const target = new URL(url);
  if (call.key !== undefined) target.searchParams.set("exaApiKey", call.key);
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await callToolOnce({
        url: target.href,
        headers: {},
        tool: "web_search_exa",
        args: { query: call.query, numResults: maxResults },
        signal: call.signal,
      });
      return parseExaText(result.text);
    } catch (error) {
      const delay = exaRetryDelays[attempt];
      if (!(error instanceof RateLimited) || delay === undefined) throw error;
      await sleep(delay, undefined, { signal: call.signal });
    }
  }
}

const tavilySchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      content: z.string().nullish(),
    }),
  ),
});

async function tavily(url: string, call: SearchCall): Promise<WebResult[]> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "felis",
      ...bearer(call.key),
    },
    body: JSON.stringify({
      query: call.query,
      search_depth: "basic",
      chunks_per_source: 3,
      max_results: maxResults,
    }),
    signal: call.signal,
  });
  if (!response.ok) throw new Error(`Tavily answered ${response.status}`);
  return tavilySchema.parse(await response.json()).results.map((item) => ({
    url: item.url,
    title: item.title ?? undefined,
    content: item.content || undefined,
  }));
}

const firecrawlSchema = z.object({
  data: z.object({
    web: z.array(
      z.object({
        url: z.string(),
        title: z.string().nullish(),
        description: z.string().nullish(),
      }),
    ),
  }),
});

async function firecrawl(url: string, call: SearchCall): Promise<WebResult[]> {
  const result = await callSearchTool({
    url,
    headers: bearer(call.key),
    tool: "firecrawl_search",
    args: { query: call.query, limit: maxResults },
    signal: call.signal,
  });
  return firecrawlSchema
    .parse(JSON.parse(result.text))
    .data.web.map((item) => ({
      url: item.url,
      title: item.title ?? undefined,
      content: item.description ?? undefined,
    }));
}

const parallelSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      publish_date: z.string().nullish(),
      excerpts: z.array(z.string()),
    }),
  ),
});

async function parallel(url: string, call: SearchCall): Promise<WebResult[]> {
  const result = await callSearchTool({
    url,
    headers: bearer(call.key),
    tool: "web_search",
    args: { objective: call.query, search_queries: [call.query] },
    signal: call.signal,
  });
  return parallelSchema.parse(result.structured).results.map((item) => ({
    url: item.url,
    title: item.title ?? undefined,
    published: item.publish_date ?? undefined,
    content: item.excerpts.join("\n\n") || undefined,
  }));
}

const tinyfishSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      snippet: z.string().nullish(),
    }),
  ),
});

async function tinyfish(url: string, call: SearchCall): Promise<WebResult[]> {
  const result = await callSearchTool({
    url,
    headers: call.key === undefined ? {} : { "x-api-key": call.key },
    tool: "search",
    args: { query: call.query },
    signal: call.signal,
  });
  return tinyfishSchema.parse(JSON.parse(result.text)).results.map((item) => ({
    url: item.url,
    title: item.title ?? undefined,
    content: item.snippet || undefined,
  }));
}

const searchers = { exa, tavily, firecrawl, parallel, tinyfish };

/** Searches through one service; any failure throws, for the next to try. */
export function searchWith(
  provider: WebSearchProvider,
  endpoints: SearchEndpoints,
  call: SearchCall,
): Promise<WebResult[]> {
  return searchers[provider](endpoints[provider], call);
}
