import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { z } from "zod";

const toolResultSchema = z.object({
  content: z
    .array(z.object({ type: z.string(), text: z.string().optional() }))
    .optional(),
  structuredContent: z.unknown().optional(),
  isError: z.boolean().optional(),
});

export type SearchToolResult = { text: string; structured: unknown };

/** A service said its shared quota is spent for now: worth trying again. */
export class RateLimited extends Error {
  override name = "RateLimited";
}

type ToolCall = {
  url: string;
  headers: Record<string, string>;
  tool: string;
  args: Record<string, unknown>;
  signal: AbortSignal;
};

function failure(message: string, tool: string): Error {
  return /rate limit/i.test(message)
    ? new RateLimited()
    : new Error(message || `${tool} failed`);
}

function toResult(raw: unknown, tool: string): SearchToolResult {
  const result = toolResultSchema.parse(raw);
  const text = (result.content ?? [])
    .flatMap((item) => (item.text === undefined ? [] : [item.text]))
    .join("\n");
  // A service reports a spent quota as a result flagged as an error.
  if (result.isError) throw failure(text, tool);
  return { text, structured: result.structuredContent };
}

const rpcReplySchema = z.object({
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
});

/** The JSON-RPC reply, sent as plain JSON or as the last server-sent event. */
function replyOf(body: string, contentType: string | null) {
  const json = contentType?.includes("text/event-stream")
    ? body
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .findLast((line) => line !== "")
    : body;
  if (json === undefined) throw new Error("Empty event stream");
  return rpcReplySchema.parse(JSON.parse(json));
}

/**
 * One stateless `tools/call` POST, no session to open: Exa's server takes it,
 * and its free quota counts requests, so this spends a quarter of a session.
 */
export async function callToolOnce(input: ToolCall): Promise<SearchToolResult> {
  const response = await fetch(input.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "user-agent": "felis",
      ...input.headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: input.tool, arguments: input.args },
    }),
    signal: input.signal,
  });
  if (response.status === 429) throw new RateLimited();
  const body = await response.text();
  if (!response.ok)
    throw new Error(`${input.tool} answered ${response.status}`);
  const reply = replyOf(body, response.headers.get("content-type"));
  if (reply.error) throw failure(reply.error.message, input.tool);
  return toResult(reply.result, input.tool);
}

/**
 * Calls one tool of a search service's MCP server and closes the connection:
 * the SDK opens the session, which some services require (TinyFish).
 */
export async function callSearchTool(
  input: ToolCall,
): Promise<SearchToolResult> {
  const transport = new StreamableHTTPClientTransport(new URL(input.url), {
    requestInit: { headers: { "user-agent": "felis", ...input.headers } },
  });
  const client = new Client({ name: "felis", version: "1" });
  try {
    await client.connect(transport, { signal: input.signal });
    const raw = await client.callTool(
      { name: input.tool, arguments: input.args },
      { signal: input.signal },
    );
    return toResult(raw, input.tool);
  } finally {
    await client.close().catch(() => undefined);
  }
}
