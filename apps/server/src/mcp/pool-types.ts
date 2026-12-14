import type { ComputerSeat, McpServer } from "@felis/shared";
import type { OAuthClientProvider } from "@modelcontextprotocol/client";
import type { Logger } from "pino";
import type { ProcessTransport } from "./process-transport.ts";

/** An agent's place in a computer, where its local servers run. */
export type McpSeat = {
  computerId: string;
  seat: ComputerSeat;
  /** The agent works there or a human watches: what is open stays open. */
  inUse(): boolean;
};

export type McpTarget =
  | { workspaceId: string; server: McpServer; computer?: undefined }
  | {
      workspaceId: string;
      server: McpServer;
      computer: { seat: () => Promise<McpSeat> };
    };

export type McpPoolDeps = {
  resolve: (workspaceId: string, ref: string) => string;
  /** The OAuth tokens of a remote server, when it has some. */
  authProvider?: (
    workspaceId: string,
    server: McpServer,
  ) => OAuthClientProvider | undefined;
  openProcess: (input: {
    computerId: string;
    seat: ComputerSeat;
    command: string[];
    env: Record<string, string>;
  }) => ProcessTransport;
  idleMs?: number;
  callTimeoutMs?: number;
  logger: Pick<Logger, "warn">;
};
