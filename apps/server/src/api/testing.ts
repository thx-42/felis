import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import type { Hono } from "hono";
import pino from "pino";
import { createApp } from "../app.ts";
import { type Auth, createAuth } from "../auth/auth.ts";
import { createRegistrant } from "../auth/registration.ts";
import { createSetup } from "../auth/setup.ts";
import { issueToken } from "../auth/setup-token.ts";
import { testPassword } from "../auth/testing/account.ts";
import { createBrowser } from "../auth/testing/passkey-client.ts";
import type { ComputerAccess } from "../computers/access.ts";
import type { Computers } from "../computers/service.ts";
import { mountSpawner } from "../computers/spawner-route.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { createTestDatabase } from "../db/testing.ts";
import type { MacScreen } from "../mac/mac-screen.ts";
import { createDevicePairing } from "../machines/device-pairing.ts";
import {
  createMachineLinks,
  type MachineLinks,
} from "../machines/machine-links.ts";
import { createMcpAccess, type McpAccessDeps } from "../mcp/agent-access.ts";
import type { Preview } from "../preview/preview.ts";
import type { GitAccess } from "../projects/git-access.ts";
import { createProjectAgents } from "../projects/project-agents.ts";
import type { ClaudeAccess } from "../providers/claude/access.ts";
import { createCodexPool } from "../providers/codex/pool.ts";
import { loadVapid } from "../push/vapid.ts";
import type { ModelFactory, ModelTimeout } from "../runs/model.ts";
import type { createRunService } from "../runs/service.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import type { UpdateSource } from "../updates/source.ts";
import { createVault } from "../vault/vault.ts";
import type { MachineInstallDeps } from "./machines.ts";
import { testServices } from "./testing-services.ts";

export const testOrigin = "https://felis.example.test";

function testMcp(deps: Omit<McpAccessDeps, "logger" | "origin">) {
  const logger = pino({ level: "silent" });
  return createMcpAccess({ ...deps, logger, origin: testOrigin });
}

// The API fixtures all use the same test password. Only its hash is shared.
// The auth suites exercise the complete installation and password sign-in.
let fixtureHash: Promise<string> | undefined;

// Better Auth counts two-factor attempts by client address across servers.
let nextClient = 0;

async function signedInBrowsers(
  app: ReturnType<typeof createApp>,
  db: Database,
  { setup, auth }: ReturnType<typeof testAuth>,
) {
  // Keep the session helpers off the auth instance exposed through Hono.
  const { test, password } = await betterAuth({
    ...auth.options,
    plugins: [testUtils()],
  }).$context;
  async function login(userId: string) {
    const cookies = await test.getCookies({ userId });
    const client = nextClient++;
    const ip = `10.0.${Math.floor(client / 250)}.${1 + (client % 250)}`;
    return createBrowser(app, testOrigin, { "x-forwarded-for": ip }, cookies);
  }

  const context = setup.start({
    token: issueToken(db, "setup"),
    handle: "teo",
    displayName: "Teo",
  });
  fixtureHash ??= password.hash(testPassword);
  const owner = setup.registerPassword(context, await fixtureHash);
  return {
    browser: await login(owner.userId),
    async signInSecondAccount() {
      const userId = newId();
      createRegistrant(db, { userId, handle: "lea", displayName: "Léa" });
      return login(userId);
    },
  };
}

function testCodex(dataDir: string, command: string[] | undefined) {
  return command
    ? createCodexPool({ dataDir, logger: pino({ level: "silent" }), command })
    : undefined;
}

/** Ends what a test server started, then removes its temporary files. */
async function cleanupServer(
  database: Awaited<ReturnType<typeof createTestDatabase>>,
  dataDir: string,
  runs: ReturnType<typeof createRunService>,
  mcp: ReturnType<typeof createMcpAccess>,
  codex: ReturnType<typeof createCodexPool> | undefined,
): Promise<void> {
  try {
    await runs.idle();
    await mcp.close();
    await codex?.stopAll();
    await database.cleanup();
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
}

/** Machine links and the codes a computer exchanges for one (D-174). */
function testPairing(db: Database) {
  const links = createMachineLinks({
    db,
    localToken: randomBytes(32).toString("base64"),
    logger: pino({ level: "silent" }),
  });
  return { links, pairing: createDevicePairing({ db, links }) };
}

/** The API's pairing route and the spawner's, when a computer pairs by code. */
function pairingMount(
  mount: AppOptions["mount"],
  devicePairing: ReturnType<typeof testPairing> | undefined,
  auth: Auth,
  db: Database,
) {
  if (!mount && !devicePairing) return undefined;
  return (target: Hono) => {
    mount?.(target, { auth, db });
    if (devicePairing) {
      mountSpawner(target, {
        links: devicePairing.links,
        pairing: devicePairing.pairing,
      });
    }
  };
}

/** Git access and agents' work in projects, when machines are linked. */
function projectsOf(
  db: Database,
  vault: ReturnType<typeof createVault>,
  links: AppOptions["links"],
  gitAccess: AppOptions["gitAccess"],
) {
  const git = gitAccess?.({ db, vault });
  const projectAgents =
    links && createProjectAgents({ db, links, gitAccess: git });
  return { git, projectAgents };
}

/** The first-run setup and the authentication of a test server. */
function testAuth(db: Database) {
  const setup = createSetup(db);
  const auth = createAuth({
    db,
    origin: testOrigin,
    secret: randomBytes(32).toString("base64"),
  });
  return { setup, auth };
}

type AppOptions = {
  modelFactory?: ModelFactory;
  modelTimeout?: ModelTimeout;
  computers?: ComputerAccess;
  /** The workspace's computers, for the routes about them. */
  computerService?: (db: Database) => Computers;
  /** Stands in for every machine's spawner, for a project's power. */
  links?: Pick<MachineLinks, "of">;
  /** A computer pairs itself by code: the API's route and the spawner's (D-174). */
  pairDevice?: boolean;
  /** Projects' previews (D-170). */
  preview?: Preview;
  /** Where new versions of felis come from (D-237). */
  updateSource?: UpdateSource;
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
  /** Git credentials asked by containers, built on the server's database and vault. */
  gitAccess?: (deps: {
    db: Database;
    vault: ReturnType<typeof createVault>;
  }) => GitAccess;
  /** Where the server logs, to read what it wrote. */
  logger?: pino.Logger;
  /** Routes outside the session check, such as a WebSocket. */
  mount?: (app: Hono, deps: { auth: Auth; db: Database }) => void;
};

function testVault(db: Database) {
  const registry = createSecretRegistry();
  return {
    registry,
    vault: createVault({ db, key: randomBytes(32), registry }),
  };
}

/** A real server on a temporary database, with the first account signed in. */
export async function createSignedInApp({
  modelFactory = () => scriptedModel(["Bonjour !"]),
  modelTimeout,
  computers,
  computerService,
  links,
  pairDevice,
  preview,
  updateSource,
  machineInstall,
  claude,
  mac,
  codexCommand,
  mcpComputers,
  googleFetch,
  gitAccess,
  logger,
  mount,
}: AppOptions = {}) {
  const database = await createTestDatabase();
  const dataDir = await mkdtemp(join(tmpdir(), "felis-data-"));
  const { db } = database;
  const { setup, auth } = testAuth(db);
  const devicePairing = pairDevice ? testPairing(db) : undefined;
  const mountAll = pairingMount(mount, devicePairing, auth, db);
  const { registry, vault } = testVault(db);
  const codex = testCodex(dataDir, codexCommand);
  const mcp = testMcp({ db, vault, registry, computers: mcpComputers });
  const { git, projectAgents } = projectsOf(db, vault, links, gitAccess);
  const services = testServices(
    {
      db,
      vault,
      mcp,
      registry,
      modelFactory,
      modelTimeout,
      computers,
      projects: projectAgents,
      codex,
      dataDir,
      ...(mac && { mac }),
    },
    updateSource,
  );
  const app = createApp({
    auth,
    ...(logger && { logger }),
    ...(mountAll && { mount: mountAll }),
    setup,
    trustProxy: { kind: "x-forwarded-for", hops: 1 },
    api: {
      auth,
      db,
      origin: testOrigin,
      dataDir,
      vault,
      computers: computerService?.(db),
      ...services,
      mcp,
      links,
      gitAccess: git,
      projectAgents,
      machineInstall,
      pairing: devicePairing?.pairing,
      claude,
      vapid: await loadVapid(dataDir, testOrigin),
      modelFactory,
      artifactKey: randomBytes(32),
      googleFetch,
      preview,
    },
  });
  const browsers = await signedInBrowsers(app, db, { setup, auth });
  return {
    app,
    db,
    ...browsers,
    dataDir,
    vault,
    ...services,
    projectAgents,
    cleanup: () => cleanupServer(database, dataDir, services.runs, mcp, codex),
  };
}
