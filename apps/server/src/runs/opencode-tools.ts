import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { toNodeHandler } from "@modelcontextprotocol/node";
import {
  createMcpHandler,
  fromJsonSchema,
  McpServer,
} from "@modelcontextprotocol/server";
import { opencodeServerName } from "../providers/opencode/turn.ts";
import { type CliTurn, runCliTool } from "./bridge.ts";
import { cliToolSpecs } from "./cli-specs.ts";
import type { ExecuteDeps } from "./execute.ts";
import { toolsOfRun } from "./tools-of-run.ts";

type Served = { url: string; token: string; close(): Promise<void> };

function toolServer(
  deps: ExecuteDeps,
  turn: CliTurn,
  beforeCall: () => void,
): McpServer {
  const server = new McpServer({ name: opencodeServerName, version: "1.0.0" });
  for (const spec of cliToolSpecs(toolsOfRun(deps, turn.job, turn))) {
    server.registerTool(
      spec.name,
      {
        description: spec.description,
        inputSchema: fromJsonSchema(
          spec.inputSchema as Parameters<typeof fromJsonSchema>[0],
        ),
      },
      async (input: unknown) => {
        beforeCall();
        const { text, images = [] } = await runCliTool(deps, turn, {
          callId: randomUUID(),
          toolName: spec.name,
          input,
        });
        return {
          content: [
            { type: "text" as const, text },
            ...images.map((image) => ({ type: "image" as const, ...image })),
          ],
        };
      },
    );
  }
  return server;
}

/**
 * Our tools for one turn, on this machine only and behind a token that dies
 * with the turn: any other program here would otherwise act as the agent.
 */
export async function serveTurnTools(
  deps: ExecuteDeps,
  turn: CliTurn,
  /** The words before a call are whole in the journal before it acts. */
  beforeCall: () => void,
): Promise<Served> {
  const token = randomBytes(32).toString("base64url");
  const expected = Buffer.from(`Bearer ${token}`);
  const handle = toNodeHandler(
    createMcpHandler(() => toolServer(deps, turn, beforeCall)),
  );
  const server = createServer((request, response) => {
    const given = Buffer.from(request.headers.authorization ?? "");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      response.writeHead(401).end();
      return;
    }
    // The adapter's types predate `exactOptionalPropertyTypes`.
    void handle(request as Parameters<typeof handle>[0], response);
  });
  // An approval may take hours to come.
  server.requestTimeout = 0;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
