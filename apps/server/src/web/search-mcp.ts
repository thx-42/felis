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

/**
 * Calls one tool of a search service's MCP server and closes the connection:
 * the SDK opens the session, which some services require (TinyFish).
 */
export async function callSearchTool(input: {
  url: string;
  headers: Record<string, string>;
  tool: string;
  args: Record<string, unknown>;
  signal: AbortSignal;
}): Promise<SearchToolResult> {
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
    const result = toolResultSchema.parse(raw);
    const text = (result.content ?? [])
      .flatMap((item) => (item.text === undefined ? [] : [item.text]))
      .join("\n");
    // A service reports a spent quota as a result flagged as an error.
    if (result.isError) throw new Error(text || `${input.tool} failed`);
    return { text, structured: result.structuredContent };
  } finally {
    await client.close().catch(() => undefined);
  }
}
