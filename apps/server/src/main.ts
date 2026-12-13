import { join } from "node:path";
import { defaultLocale } from "@felis/shared";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { sweepAppData } from "./artifacts/app/backend.ts";
import { announceSetup } from "./auth/announce-setup.ts";
import { createAuth } from "./auth/auth.ts";
import { createSetup } from "./auth/setup.ts";
import { sweepTemporary, watchAbandoned } from "./chat/temporary.ts";
import { startComputers } from "./computers/start.ts";
import { openDatabase } from "./db/database.ts";
import { parseEnv } from "./env.ts";
import { AppError } from "./errors.ts";
import { translate } from "./i18n/i18n.ts";
import { assertAddressFree } from "./instance/address.ts";
import { loadOrCreateKeyFile } from "./key-file.ts";
import { createLogger } from "./logger.ts";
import { instanceAdminId } from "./machines/admin.ts";
import {
  ensureLocalMachine,
  watchLocalMachine,
  watchRemoteMachines,
} from "./machines/local-machine.ts";
import {
  createMachineTunnels,
  startMachineTunnels,
} from "./machines/machine-tunnels.ts";
import { stopBoat } from "./machines/vm/boat-project.ts";
import { watchSleepingMachines } from "./machines/vm/vm-sleep.ts";
import { createMcpAccess } from "./mcp/agent-access.ts";
import { computerProcess } from "./mcp/computer-process.ts";
import { ensureBrowsers } from "./mcp/grants.ts";
import { startRegistrySync } from "./mcp/registry.ts";
import { moveReportsToSeats } from "./org/seat-places.ts";
import {
  createWakes,
  heartbeatReader,
  syncHeartbeats,
} from "./proactive/agent-wakes.ts";
import { createScheduler } from "./proactive/scheduler.ts";
import { createSensorWatch } from "./proactive/sensor-watch.ts";
import { createWorkflowService } from "./proactive/workflows.ts";
import { createGitAccess, type GitAccess } from "./projects/git-access.ts";
import { createProjectAgents } from "./projects/project-agents.ts";
import { watchIdleProjects } from "./projects/project-life.ts";
import { watchProjectSamples } from "./projects/project-sample.ts";
import { createCodexPool } from "./providers/codex/pool.ts";
import { createAgentNotices } from "./push/agent-notices.ts";
import { createPusher } from "./push/pusher.ts";
import { loadVapid } from "./push/vapid.ts";
import { apiKeyModel } from "./runs/model.ts";
import { createRunService } from "./runs/service.ts";
import { importAgentSecrets } from "./safe/import.ts";
import { createSecretRegistry } from "./secret-registry.ts";
import { createVault } from "./vault/vault.ts";
import { loadVaultKey } from "./vault/vault-key.ts";

const registry = createSecretRegistry();
const logger = createLogger({ registry });

try {
  const env = parseEnv(process.env);
  const {
    listen,
    dataDir,
    origin,
    trustProxy,
    vaultKey,
    webDir,
    mcpRegistryUrl,
  } = env;
  // Before the database and the schedulers: a second instance must not touch them.
  await assertAddressFree(listen);
  const secret = (
    await loadOrCreateKeyFile(join(dataDir, "auth.secret"))
  ).toString("base64");
  const { db, close } = openDatabase(join(dataDir, "felis.db"));
  ensureLocalMachine(db, translate(defaultLocale, "machines:local.name"));
  const vault = createVault({
    db,
    key: await loadVaultKey({ vaultKey, dataDir }),
    registry,
  });
  importAgentSecrets(db, vault);
  await ensureBrowsers(db, vault);
  const setup = createSetup(db);
  const auth = createAuth({ db, origin, secret });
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
  const tunnels =
    spawner === undefined
      ? undefined
      : createMachineTunnels({
          db,
          vault,
          serverPort: listen.port,
          logger,
        });
  const machineInstall =
    spawner === undefined || tunnels === undefined
      ? undefined
      : { links: spawner.links, tunnels, bundlePath: env.nodeBundle };
  const stopMachineWatch =
    spawner && watchLocalMachine(db, spawner.links.of("local"), logger);
  const stopRemoteWatch =
    spawner && watchRemoteMachines(db, spawner.links, logger);
  // No one clicks an idle stop: the boat VM stops as the administrator (D-155).
  const stopIdleWatch =
    spawner &&
    watchIdleProjects(db, spawner.links, logger, (row) =>
      stopBoat(
        {
          db,
          vault,
          logger,
          install: machineInstall ?? {},
          links: spawner.links,
        },
        row.machineId,
        instanceAdminId(db) ?? "",
      ),
    );
  const stopSampling =
    spawner && watchProjectSamples(db, spawner.links, logger);
  // A rented server with nothing started sleeps after its account's delay (D-149).
  const stopSleepWatch =
    spawner &&
    watchSleepingMachines({ db, vault, logger, install: machineInstall ?? {} });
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
      computerOf: spawner.computers.computerOf,
      openProcess: computerProcess(
        spawner.processes,
        spawner.links.of("local"),
      ),
    },
  });
  const notices = createAgentNotices({
    db,
    pusher: createPusher({ db, vapid, logger }),
  });
  const runs = createRunService({
    namesSessions: true,
    onTurn: notices.onTurn,
    onRunEnded: (agentMemberId) => {
      spawner?.computers.turnEnded(agentMemberId);
      projectAgents?.turnEnded(agentMemberId);
    },
    notices,
    db,
    vault,
    mcp,
    registry,
    logger,
    modelFactory: apiKeyModel,
    ...spawner?.forRuns,
    projects: projectAgents,
    codex,
    dataDir,
  });
  const workflows = createWorkflowService({
    db,
    vault,
    registry,
    modelFactory: apiKeyModel,
    dataDir,
    codex,
    computers: spawner?.computers.access,
    runs,
    logger,
    onPosted: notices.spoke,
  });
  const wakes = createWakes({
    db,
    logger,
    runs,
    notify: runs.signals.notify,
    onPosted: notices.spoke,
  });
  await moveReportsToSeats(db, logger);
  syncHeartbeats(db, logger, new Date());
  createScheduler({
    db,
    logger,
    onDue: async (due) => {
      if (due.kind === "workflow") await workflows.onDue(due);
      else void wakes.onDue(due);
    },
    onMissed: (due) =>
      logger.warn(
        { scheduleId: due.id, kind: due.kind },
        "Scheduled task missed while the server was down: not replayed",
      ),
    heartbeatOf: heartbeatReader(db, logger),
  }).start();
  createSensorWatch({ db, vault, workflows, logger }).start();
  // No temporary thread survives a restart.
  await sweepTemporary(db, runs);
  runs.recover();
  workflows.recover();
  if (mcpRegistryUrl) {
    startRegistrySync(db, { baseUrl: mcpRegistryUrl, logger });
  }
  watchAbandoned(db, runs, logger);
  if (!setup.isInstalled()) {
    await announceSetup(db, origin, env.setupTokenFile, logger);
  }
  if (tunnels) startMachineTunnels(tunnels, db);
  const server = serve(
    {
      fetch: createApp({
        auth,
        setup,
        trustProxy,
        ...(webDir && { webDir }),
        api: {
          auth,
          db,
          origin,
          dataDir,
          vault,
          runs,
          workflows,
          mcp,
          computers: spawner?.computers,
          links: spawner?.links,
          gitAccess,
          projectAgents,
          machineInstall,
          pairing: spawner?.pairing,
          codex,
          vapid,
          modelFactory: apiKeyModel,
          artifactKey,
          preview: spawner?.preview,
        },
        logger,
        ...(spawner && { mount: spawner.mount }),
      }).fetch,
      hostname: listen.host,
      port: listen.port,
    },
    (info) => {
      logger.info({ host: info.address, port: info.port }, "Server listening");
    },
  );
  spawner?.inject(server);
  server.on("close", () => {
    stopMachineWatch?.();
    stopRemoteWatch?.();
    stopIdleWatch?.();
    stopSampling?.();
    stopSleepWatch?.();
    void tunnels?.stop();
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
