import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const authorized = "Bearer secret-1";

function createTestServer(writable: boolean, failing: boolean): McpServer {
  const server = new McpServer({
    name: "felis-http-test",
    version: "0.0.0",
  });
  server.registerTool(
    "echo",
    {
      description: "Returns the text it was given.",
      inputSchema: { text: z.string() },
      annotations: { readOnlyHint: true },
    },
    ({ text }) => ({ content: [{ type: "text", text }] }),
  );
  if (failing) {
    server.registerTool(
      "boom",
      {
        description: "Fails with the text it was given.",
        inputSchema: { text: z.string() },
        annotations: { readOnlyHint: true },
      },
      ({ text }) => {
        throw new McpError(ErrorCode.UrlElicitationRequired, text);
      },
    );
  }
  if (!writable) return server;
  server.registerTool(
    "save",
    {
      description: "Stores the text it was given.",
      inputSchema: { text: z.string() },
      annotations: { readOnlyHint: false },
    },
    ({ text }) => ({ content: [{ type: "text", text: `saved ${text}` }] }),
  );
  return server;
}

export async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const text = await readText(request);
  return text ? JSON.parse(text) : undefined;
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  writable: boolean,
  failing: boolean,
): Promise<void> {
  if (request.headers.authorization !== authorized) {
    response.writeHead(401).end();
    return;
  }
  await serveMcp(request, response, writable, failing);
}

/** The MCP side of a test server, once the request is let in. */
export async function serveMcp(
  request: IncomingMessage,
  response: ServerResponse,
  writable = false,
  failing = false,
): Promise<void> {
  if (request.method !== "POST") {
    response.writeHead(405).end();
    return;
  }
  const server = createTestServer(writable, failing);
  // No session id: each request is handled on its own.
  const transport = new StreamableHTTPServerTransport();
  response.on("close", () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response, await readBody(request));
  } catch {
    if (!response.headersSent) response.writeHead(500).end();
  }
}

/** A stateless Streamable HTTP MCP server that demands a bearer token. */
/** `writable` adds a tool that changes something (not read-only). */
export async function startMcpHttpServer(
  writable = false,
  failing = false,
): Promise<{
  url: string;
  close(): Promise<void>;
  requests: IncomingMessage["headers"][];
}> {
  const requests: IncomingMessage["headers"][] = [];
  const server = createServer((request, response) => {
    requests.push(request.headers);
    void handle(request, response, writable, failing);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The test MCP server has no TCP address.");
  }
  return {
    url: `http://127.0.0.1:${address.port}/mcp`,
    requests,
    close: () =>
      new Promise<void>((done, fail) =>
        server.close((error) => (error ? fail(error) : done())),
      ),
  };
}
