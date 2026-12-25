import { readFileSync, writeFileSync } from "node:fs";
import { Readable, Writable } from "node:stream";
import {
  agent,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  RequestError,
} from "@agentclientprotocol/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";

/**
 * Stands in for the `opencode` program in tests: speaks the same protocol, and
 * plays the script whose path is its first argument.
 */
const [script = "", ...args] = process.argv.slice(2);

const stepsSchema = z.array(
  z.union([
    z.object({ say: z.string() }),
    z.object({ call: z.string(), with: z.record(z.string(), z.unknown()) }),
    z.object({ limit: z.number() }),
  ]),
);

async function callTool(
  server: { url: string; headers: { name: string; value: string }[] },
  name: string,
  input: Record<string, unknown>,
) {
  const mcp = new Client({ name: "fake", version: "1" });
  await mcp.connect(
    new StreamableHTTPClientTransport(new URL(server.url), {
      requestInit: {
        headers: Object.fromEntries(
          server.headers.map((one) => [one.name, one.value]),
        ),
      },
    }) as Parameters<typeof mcp.connect>[0],
  );
  const { tools } = await mcp.listTools();
  const result = await mcp.callTool({ name, arguments: input });
  await mcp.close();
  return { tools: tools.map((tool) => tool.name), result };
}

function serve() {
  let server: Parameters<typeof callTool>[0] | undefined;
  agent({ name: "fake-opencode" })
    .onRequest(methods.agent.initialize, () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentCapabilities: {},
    }))
    .onRequest(methods.agent.session.new, ({ params }) => {
      const [first] = params.mcpServers;
      if (first && "url" in first) server = first;
      return { sessionId: "s1" };
    })
    .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
      const steps = stepsSchema.parse(JSON.parse(readFileSync(script, "utf8")));
      const seen: unknown[] = [];
      for (const [index, step] of steps.entries()) {
        if ("limit" in step) {
          throw new RequestError(-32603, "Free usage limit reached.", {
            errorName: "provider.free-limit",
            status: 429,
            retryAfterMs: step.limit,
          });
        }
        if ("call" in step) {
          if (server) seen.push(await callTool(server, step.call, step.with));
          continue;
        }
        await client.notify(methods.client.session.update, {
          sessionId: params.sessionId,
          update: {
            sessionUpdate: "agent_message_chunk",
            messageId: `m${index}`,
            content: { type: "text", text: step.say },
          },
        });
      }
      const config: unknown = JSON.parse(
        process.env.OPENCODE_CONFIG_CONTENT ?? "{}",
      );
      writeFileSync(
        `${script}.log`,
        JSON.stringify({
          seen,
          config,
          env: Object.keys(process.env),
          prompt: params.prompt,
          home: process.env.HOME,
          server,
        }),
      );
      return {
        stopReason: "end_turn" as const,
        usage: { inputTokens: 12, outputTokens: 3, totalTokens: 15 },
      };
    })
    .connect(
      ndJsonStream(
        Writable.toWeb(process.stdout),
        Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>,
      ),
    );
}

if (args[0] === "models") {
  process.stdout.write(
    "opencode/big-pickle\nopencode/hy4-flash-free\nother/paid\n",
  );
} else serve();
