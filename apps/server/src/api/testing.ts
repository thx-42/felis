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
import { mountSpawner } from "../computers/spawner-route.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createDevicePairing } from "../machines/device-pairing.ts";
import { createMachineLinks } from "../machines/machine-links.ts";
import { createMcpAccess, type McpAccessDeps } from "../mcp/agent-access.ts";
import { createProjectAgents } from "../projects/project-agents.ts";
import { createCodexPool } from "../providers/codex/pool.ts";
import type { createRunService } from "../runs/service.ts";
import { scriptedModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import type { AppOptions } from "./testing-options.ts";
import { fastPassword, testServices, testVapid } from "./testing-services.ts";

export const testOrigin = "https://felis.example.test";

function testMcp(deps: Omit<McpAccessDeps, "logger" | "origin">) {
  const logger = pino({ level: "silent" });
  return createMcpAccess({ ...deps, logger, origin: testOrigin });
}

// Shared test password hash and VAPID identity; auth/push suites test directly.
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
    async signInSecondAccount(handle = "lea", displayName = "Léa") {
      const userId = newId();
      createRegistrant(db, { userId, handle, displayName });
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
    // A document still being read can write there meanwhile.
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5 });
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

function pairingOf(
  pairDevice: boolean | undefined,
  mount: AppOptions["mount"],
  auth: Auth,
  db: Database,
) {
  const devicePairing = pairDevice ? testPairing(db) : undefined;
  return {
    devicePairing,
    mountAll: pairingMount(mount, devicePairing, auth, db),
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
    password: fastPassword,
  });
  return { setup, auth };
}

function testVault(db: Database) {
  const registry = createSecretRegistry();
  return {
    registry,
    vault: createVault({ db, key: randomBytes(32), registry }),
  };
}

/** The vault, services, clients and Gateway a test server runs on its database. */
function testStack(options: AppOptions, db: Database, dataDir: string) {
  const { registry, vault } = testVault(db);
  const gateway = options.gateway?.({ db, vault, dataDir });
  const codex = testCodex(dataDir, options.codexCommand);
  const mcp = testMcp({ db, vault, registry, computers: options.mcpComputers });
  const { git, projectAgents } = projectsOf(
    db,
    vault,
    options.links,
    options.gitAccess,
  );
  const modelFactory =
    options.modelFactory ?? (() => scriptedModel(["Bonjour !"]));
  const services = testServices({
    pricing: options.pricing,
    db,
    vault,
    mcp,
    registry,
    modelFactory,
    modelTimeout: options.modelTimeout,
    computers: options.computers,
    projects: projectAgents,
    codex,
    dataDir,
    ...(options.mac && { mac: options.mac }),
    nightly: options.nightly,
    updateSource: options.updateSource,
    ...(options.workflowHttp ? { workflowHttp: options.workflowHttp } : {}),
  });
  return {
    vault,
    gateway,
    codex,
    mcp,
    git,
    projectAgents,
    modelFactory,
    services,
  };
}

const instanceServices = (
  { reset, backups }: AppOptions,
  deps: { db: Database; dataDir: string },
) => ({ reset: reset?.(deps), backups: backups?.(deps) });

/** A real server on a temporary database, with the first account signed in. */
export async function createSignedInApp(options: AppOptions = {}) {
  const { logger, mount, preview, ...stackOptions } = options;
  const database = await createTestDatabase();
  const dataDir = await mkdtemp(join(tmpdir(), "felis-data-"));
  const { db } = database;
  const { setup, auth } = testAuth(db);
  const { devicePairing, mountAll } = pairingOf(
    options.pairDevice,
    mount,
    auth,
    db,
  );
  const stack = testStack(stackOptions, db, dataDir);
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
      vault: stack.vault,
      computers: options.computerService?.(db),
      ...stack.services,
      mcp: stack.mcp,
      links: options.links,
      gitAccess: stack.git,
      projectAgents: stack.projectAgents,
      machineInstall: options.machineInstall,
      hostLinkFile: options.hostLinkFile,
      pairing: devicePairing?.pairing,
      gateway: stack.gateway,
      claude: options.claude,
      vapid: await testVapid(dataDir, testOrigin),
      modelFactory: stack.modelFactory,
      artifactKey: randomBytes(32),
      googleFetch: options.googleFetch,
      webSearchKeyCheck: options.webSearchKeyCheck,
      preview,
      ...instanceServices(options, { db, dataDir }),
    },
  });
  const browsers = await signedInBrowsers(app, db, { setup, auth });
  return {
    app,
    db,
    ...browsers,
    dataDir,
    vault: stack.vault,
    gateway: stack.gateway,
    ...stack.services,
    projectAgents: stack.projectAgents,
    cleanup: () =>
      cleanupServer(
        database,
        dataDir,
        stack.services.runs,
        stack.mcp,
        stack.codex,
      ),
  };
}
