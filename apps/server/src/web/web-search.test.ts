import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { webSearchKey, workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { readText } from "../mcp/testing/http-server.ts";
import { searchEndpoints, searchWith } from "./search-providers.ts";
import { searchWeb } from "./web-search.ts";
import { webTool } from "./web-tools.ts";

const exaText = [
  "Title: Node.js 26\nURL: https://nodejs.org/en/blog/26\nPublished: 2026-04-22\nText: Node.js 26 is out.",
  "Title: N/A\nURL: https://example.com/x\nPublished: N/A\nText: Other.",
].join("\n\n---\n\n");

let db: Database;
let cleanup: () => Promise<void>;
const servers: Server[] = [];
const seen: { tavilyAuth?: string | undefined; exaQuery?: string } = {};

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const rateLimited = `event: message\ndata: ${JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  error: { code: -32000, message: "You've hit Exa's free MCP rate limit." },
})}\n\n`;

/**
 * Exa's MCP endpoint: one `web_search_exa` tool answering in its text blocks,
 * after refusing the first `refusals` requests as its free quota does.
 */
function fakeExa(refusals = 0): Server {
  let refused = 0;
  return createServer(async (request, response) => {
    if (refused < refusals) {
      refused += 1;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(rateLimited);
      return;
    }
    const mcp = new McpServer({ name: "fake-exa", version: "0.0.0" });
    mcp.registerTool(
      "web_search_exa",
      { inputSchema: { query: z.string(), numResults: z.number() } },
      ({ query }) => {
        seen.exaQuery = query;
        return { content: [{ type: "text", text: exaText }] };
      },
    );
    const transport = new StreamableHTTPServerTransport();
    response.on("close", () => void mcp.close());
    await mcp.connect(transport);
    const body = await readText(request);
    await transport.handleRequest(
      request,
      response,
      body ? JSON.parse(body) : undefined,
    );
  });
}

/** Tavily with a spent quota. */
function spentTavily(): Server {
  return createServer((request, response) => {
    seen.tavilyAuth = request.headers.authorization;
    response.writeHead(429).end();
  });
}

beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
  db.insert(workspace)
    .values({
      id: "ws",
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
});

afterEach(async () => {
  for (const server of servers.splice(0)) server.close();
  await cleanup();
});

const vault = {
  resolve: (_workspaceId: string, ref: string) =>
    ref === "{{vault:tavily}}" ? "tvly-secret" : "",
};

test("passes a search to Exa's free endpoint when the workspace's key is spent", async () => {
  const exa = await listen(fakeExa());
  const tavily = await listen(spentTavily());
  const warnings: unknown[] = [];
  db.insert(webSearchKey)
    .values({
      id: "k1",
      workspaceId: "ws",
      provider: "tavily",
      apiKeyRef: "{{vault:tavily}}",
      createdAt: new Date(),
    })
    .run();
  const outcome = await searchWeb(
    {
      db,
      vault,
      logger: { warn: (...args: unknown[]) => warnings.push(args) },
      searchEndpoints: { ...searchEndpoints, exa: `${exa}/mcp`, tavily },
    },
    { workspaceId: "ws", query: "node 26 release" },
  );
  expect(seen.tavilyAuth).toBe("Bearer tvly-secret");
  expect(seen.exaQuery).toBe("node 26 release");
  expect(warnings).toHaveLength(1);
  expect(JSON.stringify(warnings)).toContain('"provider":"tavily"');
  expect(JSON.stringify(warnings)).not.toContain("tvly-secret");
  expect(outcome).toEqual({
    provider: "exa",
    results: [
      {
        url: "https://nodejs.org/en/blog/26",
        title: "Node.js 26",
        published: "2026-04-22",
        content: "Node.js 26 is out.",
      },
      {
        url: "https://example.com/x",
        title: undefined,
        published: undefined,
        content: "Other.",
      },
    ],
  });
});

test("tries Exa's free endpoint again while its shared quota refuses", async () => {
  const exa = await listen(fakeExa(2));
  const outcome = await searchWeb(
    { db, vault, searchEndpoints: { ...searchEndpoints, exa: `${exa}/mcp` } },
    { workspaceId: "ws", query: "node 26 release" },
  );
  expect(outcome.provider).toBe("exa");
  expect(outcome.results[0]?.url).toBe("https://nodejs.org/en/blog/26");
});

test("names every service tried when none answers", async () => {
  const down = await listen(
    createServer((_request, response) => response.writeHead(503).end()),
  );
  await expect(
    searchWeb(
      {
        db,
        vault,
        searchEndpoints: { ...searchEndpoints, exa: `${down}/mcp` },
      },
      { workspaceId: "ws", query: "x" },
    ),
  ).rejects.toMatchObject({
    code: "WEB_SEARCH_FAILED",
    params: { providers: "exa" },
  });
});

function fakeMcp(
  name: string,
  tool: string,
  headersSeen: Record<string, string | undefined>,
  reply: () => {
    content: { type: "text"; text: string }[];
    structuredContent?: Record<string, unknown>;
  },
): Promise<string> {
  return listen(
    createServer(async (request, response) => {
      headersSeen[name] =
        request.headers.authorization ??
        (request.headers["x-api-key"] as string | undefined);
      const mcp = new McpServer({ name, version: "0.0.0" });
      mcp.registerTool(tool, {}, reply);
      const transport = new StreamableHTTPServerTransport();
      response.on("close", () => void mcp.close());
      await mcp.connect(transport);
      const body = await readText(request);
      await transport.handleRequest(
        request,
        response,
        body ? JSON.parse(body) : undefined,
      );
    }),
  );
}

const jsonReply = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});

test("parses firecrawl and tinyfish MCP answers with nullable fields", async () => {
  const headersSeen: Record<string, string | undefined> = {};
  const firecrawl = await fakeMcp(
    "firecrawl",
    "firecrawl_search",
    headersSeen,
    () =>
      jsonReply({
        data: {
          web: [
            { url: "https://fc.example", title: null, description: "Desc" },
          ],
        },
      }),
  );
  const tinyfish = await fakeMcp("tinyfish", "search", headersSeen, () =>
    jsonReply({
      results: [{ url: "https://tf.example", title: null, snippet: null }],
    }),
  );
  const endpoints = { ...searchEndpoints, firecrawl, tinyfish };
  const signal = AbortSignal.timeout(5_000);
  expect(
    await searchWith("firecrawl", endpoints, {
      query: "q",
      key: "fc-k",
      signal,
    }),
  ).toEqual([{ url: "https://fc.example", title: undefined, content: "Desc" }]);
  expect(
    await searchWith("tinyfish", endpoints, {
      query: "q",
      key: "tf-k",
      signal,
    }),
  ).toEqual([
    { url: "https://tf.example", title: undefined, content: undefined },
  ]);
  expect(headersSeen).toEqual({ firecrawl: "Bearer fc-k", tinyfish: "tf-k" });
});

test("parses parallel structured MCP answers", async () => {
  const headersSeen: Record<string, string | undefined> = {};
  const parallel = await fakeMcp("parallel", "web_search", headersSeen, () => ({
    content: [{ type: "text", text: "" }],
    structuredContent: {
      results: [
        {
          url: "https://par.example",
          title: "Par",
          publish_date: "2026-01-01",
          excerpts: ["A", "B"],
        },
      ],
    },
  }));
  const endpoints = { ...searchEndpoints, parallel };
  expect(
    await searchWith("parallel", endpoints, {
      query: "q",
      key: "pa-k",
      signal: AbortSignal.timeout(5_000),
    }),
  ).toEqual([
    {
      url: "https://par.example",
      title: "Par",
      published: "2026-01-01",
      content: "A\n\nB",
    },
  ]);
  expect(headersSeen.parallel).toBe("Bearer pa-k");
});

test("webTool translates bad input and private fetch refusals", async () => {
  const where = { db, vault, workspaceId: "ws", agentMemberId: "agent-1" };
  expect(await webTool(where, "web_search", { query: "   " })).toMatchObject({
    failed: true,
  });
  expect(
    await webTool(where, "web_fetch", { url: "http://127.0.0.1:3000/" }),
  ).toMatchObject({ failed: true });
});
