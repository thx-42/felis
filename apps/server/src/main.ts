import { join } from "node:path";
import { defaultLocale } from "@felis/shared";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { sweepAppData } from "./artifacts/app/backend.ts";
import { announceSetup } from "./auth/announce-setup.ts";
import { createAuth } from "./auth/auth.ts";
import { createSetup } from "./auth/setup.ts";
import { sweepTemporary, watchAbandoned } from "./chat/temporary.ts";
import { seatCurrentAgents } from "./computers/agent-seats.ts";
import { startComputers } from "./computers/start.ts";
import { openDatabase } from "./db/database.ts";
import { nightlyDevtools } from "./devtools/nightly.ts";
import { closeOcr } from "./documents/ocr.ts";
import { parseEnv } from "./env.ts";
import { AppError } from "./errors.ts";
import { createGatewayHooks, startGateway } from "./gateway/start.ts";
import { translate } from "./i18n/i18n.ts";
import { assertAddressFree } from "./instance/address.ts";
import { instanceBackups } from "./instance/backup/instance-backups.ts";
import { startHousekeeping } from "./instance/housekeeping.ts";
import { nightlyReset, resetIfAsked } from "./instance/reset.ts";
import { serverShutdown, stopOnSignals } from "./instance/stop-signals.ts";
import { loadOrCreateKeyFile } from "./key-file.ts";
import { createLogger } from "./logger.ts";
import { ensureLocalMachine } from "./machines/local-machine.ts";
import {
  createMachineTunnels,
  startMachineTunnels,
} from "./machines/machine-tunnels.ts";
import { watchMachines } from "./machines/watch-machines.ts";
import { createMcpAccess } from "./mcp/agent-access.ts";
import { computerProcess } from "./mcp/computer-process.ts";
import { ensureBrowsers } from "./mcp/grants.ts";
import { startRegistrySync } from "./mcp/registry.ts";
import { moveReportsToSeats } from "./org/seat-places.ts";
import { settleAboutQuestions } from "./people/settle-about.ts";
import { startProactive } from "./proactive/start.ts";
import { createWorkflowService } from "./proactive/workflows.ts";
import { createGitAccess, type GitAccess } from "./projects/git-access.ts";
import { createProjectAgents } from "./projects/project-agents.ts";
import { createCodexPool } from "./providers/codex/pool.ts";
import { createPricing } from "./providers/pricing.ts";
import { createAgentNotices } from "./push/agent-notices.ts";
import { createEventReminders } from "./push/event-reminders.ts";
import { createPusher } from "./push/pusher.ts";
import { loadVapid } from "./push/vapid.ts";
import { createRelay } from "./relay/relay.ts";
import { moveChiefPowersToTeams } from "./roles/chief-powers.ts";
import { apiKeyModel } from "./runs/model.ts";
import { createRunService } from "./runs/service.ts";
import { importAgentSecrets } from "./safe/import.ts";
import { createSecretRegistry } from "./secret-registry.ts";
import { prepareUpdates } from "./updates/start.ts";
import { createVault } from "./vault/vault.ts";
import { loadVaultKey } from "./vault/vault-key.ts";

const registry = createSecretRegistry();
const logger = createLogger({ registry });

try {
  const env = parseEnv(process.env);
  const { listen, dataDir, origin, trustProxy, vaultKey, webDir } = env;
  // Before the database and the schedulers: a second instance must not touch them.
  await assertAddressFree(listen);
  await resetIfAsked(dataDir, logger);
  const authKey = await loadOrCreateKeyFile(join(dataDir, "auth.secret"));
  const { db, close } = openDatabase(join(dataDir, "felis.db"));
  let shutdown = async () => close();
  stopOnSignals(() => shutdown(), { logger });
  ensureLocalMachine(db, translate(defaultLocale, "machines:local.name"));
  const key = await loadVaultKey({ vaultKey, dataDir });
  const backups = instanceBackups({ dataDir, vaultKey: key, logger });
  const vault = createVault({ db, key, registry });
  importAgentSecrets(db, vault);
  settleAboutQuestions(db);
  await ensureBrowsers(db, vault);
  const setup = createSetup(db);
  const auth = createAuth({ db, origin, secret: authKey.toString("base64") });
  const vapid = await loadVapid(dataDir, origin);
  await sweepAppData(db, dataDir);
  const artifactKey = await loadOrCreateKeyFile(join(dataDir, "artifact.key"));
  // Set right after the spawner starts, before any spawner can connect.
  let gitAccess: GitAccess | undefined;
  const spawner =
    env.spawnerTokenFile === undefined
      ? undefined
      : await startComputers({
          auth,
          db,
          tokenFile: env.spawnerTokenFile,
          notify: (workspaceId) => runs.signals.notify(workspaceId),
          logger,
          onGitAsk: (machineId, ask) => gitAccess?.ask(machineId, ask),
          nodeBundle: env.nodeBundle,
          preview: { origin, domain: env.previewDomain, port: env.previewPort },
        });
  gitAccess =
    spawner && createGitAccess({ db, vault, links: spawner.links, logger });
  const projectAgents =
    spawner && createProjectAgents({ db, links: spawner.links, gitAccess });
  // Each installed SSH machine keeps a reverse tunnel to this server's HTTP port.
  const tunnels = spawner
    ? createMachineTunnels({ db, vault, serverPort: listen.port, logger })
    : undefined;
  const machineInstall =
    spawner === undefined || tunnels === undefined
      ? undefined
      : { links: spawner.links, tunnels, bundlePath: env.nodeBundle };
  const stopWatching =
    spawner &&
    watchMachines({
      db,
      vault,
      logger,
      links: spawner.links,
      install: machineInstall ?? {},
    });
  const codex = createCodexPool({
    dataDir,
    logger,
    ...(env.codexCommand && { command: env.codexCommand }),
  });
  const mcp = createMcpAccess({
    db,
    vault,
    registry,
    logger,
    origin,
    computers: spawner && {
      seatOf: spawner.computers.mcpSeat,
      openProcess: computerProcess(
        spawner.processes,
        spawner.links.of("local"),
      ),
    },
  });
  const hooks = createGatewayHooks(logger);
  const pusher = createPusher({ db, vapid, logger });
  const noticeDeps = { db, pusher, onNotice: hooks.onNotice };
  const notices = createAgentNotices(noticeDeps);
  const eventReminders = createEventReminders(noticeDeps);
  const { hold, updates } = prepareUpdates({
    db,
    dataDir,
    version: env.version,
    releasesUrl: env.releasesUrl,
    updatedBy: env.updatedBy,
    link: spawner?.links.of("local"),
    logger,
  });
  const relay = await createRelay({ ...env, db, logger });
  const devtools = nightlyDevtools(env.version, db, logger);
  const shared = {
    db,
    vault,
    codex,
    dataDir,
    pricing: createPricing({ dataDir, logger }),
  };
  const runs = createRunService({
    ...shared,
    devtools: devtools.recorder,
    held: hold.held,
    namesSessions: true,
    onTurn: hooks.onTurn(notices),
    onProgress: hooks.onProgress(),
    sendGatewayFile: hooks.sendFile,
    onRunEnded: (agentMemberId) => {
      spawner?.computers.turnEnded(agentMemberId);
      projectAgents?.turnEnded(agentMemberId);
    },
    notices,
    mcp,
    registry,
    logger,
    modelFactory: apiKeyModel,
    ...spawner?.forRuns,
    projects: projectAgents,
    hostLinkFile: env.hostLinkFile,
  });
  const services = { db, vault, codex, logger, dataDir, runs };
  const started = startGateway({ ...services, origin });
  hooks.attach(started);
  hold.onRelease(() => runs.goals.pump());
  const workflows = createWorkflowService({
    ...services,
    registry,
    modelFactory: apiKeyModel,
    computers: spawner?.computers.access,
    onPosted: notices.spoke,
  });
  await moveReportsToSeats(db, logger);
  await moveChiefPowersToTeams(db, logger);
  await seatCurrentAgents(db, logger);
  const proactive = startProactive({
    db,
    vault,
    modelFactory: apiKeyModel,
    dataDir,
    codex,
    logger,
    runs,
    workflows,
    onPosted: notices.spoke,
    onUrgent: notices.urgent,
    remindEvent: eventReminders,
    held: hold.held,
  });
  // No temporary thread survives a restart.
  await sweepTemporary(db, runs);
  runs.recover();
  workflows.recover();
  startHousekeeping({ runs, dataDir, ...backups, logger });
  if (env.mcpRegistryUrl) {
    startRegistrySync(db, { baseUrl: env.mcpRegistryUrl, logger });
  }
  watchAbandoned(db, runs, logger);
  if (!setup.isInstalled())
    await announceSetup(db, origin, env.setupTokenFile, logger);
  updates.start();
  void started.start().catch((error) => {
    logger.warn({ err: error }, "Gateway startup failed");
  });
  if (tunnels) startMachineTunnels(tunnels, db);
  const server = serve(
    {
      fetch: createApp({
        auth,
        setup,
        trustProxy,
        ...(webDir && { webDir }),
        api: {
          ...shared,
          auth,
          origin,
          runs,
          workflows,
          mcp,
          computers: spawner?.computers,
          reviewing: proactive.reviewing,
          links: spawner?.links,
          gitAccess,
          machineInstall,
          hostLinkFile: env.hostLinkFile,
          pairing: spawner?.pairing,
          vapid,
          modelFactory: apiKeyModel,
          artifactKey,
          backups,
          preview: spawner?.preview,
          updates,
          relay,
          gateway: started.gateway,
          reset: nightlyReset(env, { db, logger, links: spawner?.links }),
          devtools: devtools.api,
        },
        logger,
        ...(spawner && { mount: spawner.mount }),
      }).fetch,
      hostname: listen.host,
      port: listen.port,
    },
    ({ address: host, port }) =>
      logger.info({ host, port }, "Server listening"),
  );
  spawner?.inject(server);
  relay.start(server);
  shutdown = serverShutdown({
    server,
    stops: [
      () => relay.stop(),
      () => proactive.stop(),
      () => workflows.shutdown(),
      () => stopWatching?.(),
      () => tunnels?.stop(),
      () => codex.stopAll(),
      () => mcp.close(),
      () => closeOcr(),
      () => started.stop(),
    ],
    close,
    logger,
  });
  server.on("error", (error) => {
    logger.error(
      { err: error },
      "Server error: check that the listening address and port are free",
    );
    close();
    process.exitCode = 1;
  });
} catch (error) {
  if (!(error instanceof AppError)) throw error;
  logger.error({ code: error.code }, error.message);
  process.exitCode = 1;
}
