import type { GitCredentialAsk } from "@felis/shared";
import type { Hono } from "hono";
import type { Logger } from "pino";
import type { Auth } from "../auth/auth.ts";
import type { Database } from "../db/database.ts";
import { loadOrCreateKeyFile } from "../key-file.ts";
import { createMacScreen } from "../mac/mac-screen.ts";
import { createDevicePairing } from "../machines/device-pairing.ts";
import { localMachineId, refreshMachine } from "../machines/local-machine.ts";
import {
  createMachineLinks,
  type MachineStates,
} from "../machines/machine-links.ts";
import { createPreview } from "../preview/preview.ts";
import { previewDomainOf } from "../preview/preview-host.ts";
import { createProcessRelay } from "./process-relay.ts";
import { createScreenRelay } from "./screen-relay.ts";
import { mountScreen } from "./screen-route.ts";
import { createComputers } from "./service.ts";
import { mountSpawner } from "./spawner-route.ts";
import { mountTerminal } from "./terminal-route.ts";

const sweepEveryMs = 15_000;

/** Where computers download felis-node, when the bundle is configured (D-174). */
function installOf(input: {
  nodeBundle?: string | undefined;
  preview: { origin: string };
}) {
  if (!input.nodeBundle) return {};
  return {
    install: { origin: input.preview.origin, bundlePath: input.nodeBundle },
  };
}

/** Each machine's link; a remote machine is asked what it has as soon as it connects. */
function linksOf(
  input: {
    db: Database;
    logger: Logger;
    onGitAsk?(machineId: string, ask: GitCredentialAsk): void;
  },
  localToken: string,
  onLocalStates: (states: MachineStates) => void,
) {
  const links = createMachineLinks({
    db: input.db,
    localToken,
    logger: input.logger,
    onGitAsk: (machineId, ask) => input.onGitAsk?.(machineId, ask),
    // Online as soon as it connects, not at the next 15 s round.
    onConnect: (machineId) => {
      if (machineId === localMachineId) return;
      void refreshMachine(
        input.db,
        links.of(machineId),
        machineId,
        input.logger,
      );
    },
    onStates: (machineId, states) => {
      if (machineId === localMachineId) onLocalStates(states);
    },
  });
  return links;
}

/**
 * Computers, when a spawner is configured: each machine's link, the service,
 * its idle sweep and the spawner's route. Agents' computers stay local.
 */
export async function startComputers(input: {
  auth: Auth;
  db: Database;
  tokenFile: string;
  notify(workspaceId: string): void;
  logger: Logger;
  onGitAsk?(machineId: string, ask: GitCredentialAsk): void;
  /** The felis-node bundle computers download to join (D-174). */
  nodeBundle?: string | undefined;
  /** felis's origin and where projects' previews are served (D-170). */
  preview: {
    origin: string;
    domain?: string | undefined;
    port?: number | undefined;
  };
}) {
  // The spawner sends the file's text as is: base64, like the file.
  const token = (await loadOrCreateKeyFile(input.tokenFile)).toString("base64");
  const links = linksOf(input, token, (states) => computers.onStates(states));
  const pairing = createDevicePairing({ db: input.db, links });
  const computers = createComputers({
    ...input,
    link: links.of(localMachineId),
  });
  setInterval(() => void computers.sweep(), sweepEveryMs).unref();
  const relay = createScreenRelay();
  const processes = createProcessRelay();
  const preview = createPreview({
    db: input.db,
    links,
    relay,
    logger: input.logger,
    origin: new URL(input.preview.origin),
    domain: previewDomainOf(input.preview.origin, input.preview.domain),
    port: input.preview.port,
  });
  let inject: ReturnType<typeof mountSpawner>["injectWebSocket"] | undefined;
  return {
    computers,
    /** Processes run in computers (MCP servers), reached through the spawner. */
    processes,
    links,
    /** Codes a computer exchanges for its machine token (D-174). */
    pairing,
    /** What agents' turns reach: their computers and the linked Mac's screen (D-198). */
    forRuns: {
      computers: computers.access,
      mac: createMacScreen({ db: input.db, links, logger: input.logger }),
    },
    preview, // Projects' pages, each on its own origin.
    mount(app: Hono): void {
      const sockets = mountSpawner(app, {
        links,
        relay,
        processes,
        pairing,
        ...installOf(input),
      });
      mountScreen(app, sockets.upgradeWebSocket, {
        auth: input.auth,
        origin: input.preview.origin,
        db: input.db,
        link: links.of(localMachineId),
        relay,
        computers,
        logger: input.logger,
      });
      mountTerminal(app, sockets.upgradeWebSocket, {
        auth: input.auth,
        origin: input.preview.origin,
        db: input.db,
        links,
        processes,
        logger: input.logger,
      });
      inject = sockets.injectWebSocket;
    },
    /** Attaches WebSockets, then the previews, to the Node server. */
    inject: (
      server: Parameters<ReturnType<typeof mountSpawner>["injectWebSocket"]>[0],
    ) => {
      inject?.(server);
      preview.attach(server);
    },
  };
}
