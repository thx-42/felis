import type { WebSearchProvider } from "@felis/shared";
import type { Hono } from "hono";
import type pino from "pino";
import type { Auth } from "../auth/auth.ts";
import type { ComputerAccess } from "../computers/access.ts";
import type { Computers } from "../computers/service.ts";
import type { Database } from "../db/database.ts";
import type { GatewayService } from "../gateway/types.ts";
import type { InstanceBackups } from "../instance/backup/instance-backups.ts";
import type { InstanceReset } from "../instance/reset.ts";
import type { MacScreen } from "../mac/mac-screen.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import type { McpAccessDeps } from "../mcp/agent-access.ts";
import type { Preview } from "../preview/preview.ts";
import type { GitAccess } from "../projects/git-access.ts";
import type { ClaudeAccess } from "../providers/claude/access.ts";
import type { Pricing } from "../providers/pricing.ts";
import type { Relay } from "../relay/relay.ts";
import type { ModelFactory, ModelTimeout } from "../runs/model.ts";
import type { UpdateSource } from "../updates/source.ts";
import type { createVault } from "../vault/vault.ts";
import type { MachineInstallDeps } from "./machines.ts";

/** What a test changes in the server `createSignedInApp` builds. */
export type AppOptions = {
  modelFactory?: ModelFactory;
  modelTimeout?: ModelTimeout;
  computers?: ComputerAccess;
  /** The workspace's computers, for the routes about them. */
  computerService?: (db: Database) => Computers;
  /** Stands in for every machine's spawner, for a project's power and the Mac bridge. */
  links?: Pick<MachineLinks, "of"> &
    Partial<Pick<MachineLinks, "machineOfToken">>;
  /** A computer pairs itself by code: the API's route and the spawner's (D-174). */
  pairDevice?: boolean;
  /** Projects' previews (D-170). */
  preview?: Preview;
  /** Where new versions of felis come from (D-237). */
  updateSource?: UpdateSource;
  /** Erasing the instance, built on its database and data folder (D-259). */
  reset?: (deps: { db: Database; dataDir: string }) => InstanceReset;
  /** How phones reach the instance (D-417). */
  relay?: (deps: { db: Database; dataDir: string }) => Promise<Relay>;
  backups?: (deps: { db: Database; dataDir: string }) => InstanceBackups;
  /** Installing felis-node on an SSH machine; mutable, filled after startup. */
  machineInstall?: MachineInstallDeps;
  claude?: ClaudeAccess;
  /** The linked Mac's screen, for `mac_*` tools (D-198). */
  mac?: MacScreen;
  /** A stand-in for `codex app-server`, to run ChatGPT agents offline. */
  codexCommand?: string[];
  /** Where local MCP servers start, standing in for the spawner. */
  mcpComputers?: McpAccessDeps["computers"];
  /** Answers Google's token endpoint. */
  googleFetch?: typeof fetch;
  /** Tries a web search key; tests accept or refuse it themselves. */
  webSearchKeyCheck?: (
    provider: WebSearchProvider,
    key: string,
  ) => Promise<void>;
  /** Test seams of the workflow HTTP node, for local mock servers. */
  workflowHttp?: { fetch?: typeof fetch; allowPrivateHosts?: boolean };
  /** Git credentials asked by containers, built on the server's database and vault. */
  gitAccess?: (deps: {
    db: Database;
    vault: ReturnType<typeof createVault>;
  }) => GitAccess;
  /** The Gateway's connections, built on the server's database and vault. */
  gateway?: (deps: {
    db: Database;
    vault: ReturnType<typeof createVault>;
    dataDir: string;
  }) => GatewayService;
  /** Where the server logs, to read what it wrote. */
  logger?: pino.Logger;
  /** Public model prices for the usage report; without it no test touches the network. */
  pricing?: Pricing;
  /** A nightly's version: records model calls and serves the devtools (D-276). */
  nightly?: string;
  /** The Mac app's link of the Mac this server runs on (D-289). */
  hostLinkFile?: string;
  /** Routes outside the session check, such as a WebSocket. */
  mount?: (app: Hono, deps: { auth: Auth; db: Database }) => void;
};
