import type { SpawnerLink } from "../computers/link.ts";
import type { ProcessRelay } from "../computers/process-relay.ts";
import { browserCommand } from "./officials.ts";
import type { McpPoolDeps } from "./pool-types.ts";
import { ProcessTransport } from "./process-transport.ts";

/** Starts an MCP server in a computer: the spawner joins the relay session. */
export function computerProcess(
  relay: ProcessRelay,
  link: Pick<SpawnerLink, "request">,
): McpPoolDeps["openProcess"] {
  return ({ computerId, seat, command, env }) =>
    new ProcessTransport(async (listener) => {
      const { sessionId, joined } = relay.open(listener);
      // Rejects when the spawner never joins or refuses; awaited below.
      joined.catch(() => undefined);
      try {
        await link.request({
          type: "process.open",
          computerId,
          seat,
          desktop: command[0] === browserCommand,
          sessionId,
          command,
          env,
        });
      } catch (error) {
        relay.fail(
          sessionId,
          error instanceof Error ? error : new Error(String(error)),
        );
        throw error;
      }
      return joined;
    });
}
