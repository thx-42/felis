import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import Docker from "dockerode";
import { pino } from "pino";
import { z } from "zod";
import { ensureImage } from "./computer-image.ts";
import { connect, type Log } from "./connection.ts";
import { loadDeviceConfig } from "./device-config.ts";
import { createDockerDriver, type DockerDriver } from "./docker-driver.ts";
import { dockerOptions } from "./docker-socket.ts";
import { createFolderDriver } from "./folder-driver.ts";
import { noGitBridges } from "./folder-git.ts";
import { folderRoots } from "./folder-roots.ts";
import {
  createGitBridges,
  dockerRelay,
  type GitBridges,
  runningProjects,
} from "./git-bridge.ts";
import { appHostBridge } from "./host-bridge.ts";
import { createInstanceDriver } from "./instance/instance-driver.ts";
import { dockerLanGuard } from "./lan-guard.ts";
import { pairDevice } from "./pair-command.ts";

const envSchema = z.object({
  /** Set by felis for a server it installed (D-152); a paired computer has neither. */
  FELIS_SPAWNER_URL: z.url({ protocol: /^wss?$/ }).optional(),
  FELIS_SPAWNER_TOKEN_FILE: z.string().min(1).optional(),
  /** Where folder-mode projects live; defaults to ~/felis (D-174). */
  FELIS_FOLDER_BASE: z.string().min(1).optional(),
  /** Which project lives in which folder; written by the Mac app (D-196). */
  FELIS_FOLDERS_FILE: z.string().min(1).optional(),
  /** The Mac app runs a second node for Docker only: it does not share the screen. */
  FELIS_NO_HOST: z.string().optional(),
  FELIS_COMPUTER_IMAGE: z.string().default("felis-computer"),
  FELIS_COMPUTER_NETWORK: z.string().default("felis-computers"),
  FELIS_COMPUTER_CPUS: z.coerce.number().min(0.25).default(2),
});
type Config = z.infer<typeof envSchema>;

const logger = pino({ name: "spawner" });
const log: Log = (message, detail) => {
  if (detail === undefined) logger.info(message);
  else logger.warn({ err: detail }, message);
};

/** The token the server wrote in the shared volume, once it exists. */
async function waitForToken(path: string): Promise<string> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return (await readFile(path, "utf8")).trim();
    } catch {
      if (attempt === 0) log("Waiting for the server's token…");
      await new Promise((done) => setTimeout(done, 2000));
    }
  }
}

/** `felis-node pair <code> --server <url> [--name <name>]` (D-174). */
async function pairCommand(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      server: { type: "string" },
      name: { type: "string" },
    },
  });
  const [code] = positionals;
  if (code === undefined || values.server === undefined) {
    log(
      "Usage: felis-node pair <code> --server <https://your-felis> [--name <name>]. Get the code in Settings > Machines > Add this computer.",
    );
    process.exit(2);
  }
  try {
    const saved = await pairDevice({
      server: values.server,
      code,
      name: values.name,
    });
    log(`Paired. Start felis-node to connect to ${saved.url}.`);
  } catch (error) {
    log("Pairing failed.", error);
    process.exit(1);
  }
}

async function dockerAnswers(docker: Docker): Promise<boolean> {
  try {
    await docker.ping();
    return true;
  } catch {
    return false;
  }
}

/** Projects as containers, with the local network rules and the Git relay. */
async function dockerSetup(
  docker: Docker,
  config: Config,
): Promise<{ driver: DockerDriver; git: GitBridges }> {
  const image = config.FELIS_COMPUTER_IMAGE;
  // Fetched ahead: the first computer need not wait for the download.
  ensureImage(docker, image).catch((error: unknown) => {
    log("The computers' image could not be fetched yet.", error);
  });
  const lan = dockerLanGuard(docker, image, (error) =>
    log(
      "The local network rules could not be set: projects and computers are not isolated.",
      error,
    ),
  );
  // Set once at start; each project or computer start tries again until they hold (D-156).
  void lan.ensure();
  const driver = createDockerDriver(
    docker,
    {
      image: config.FELIS_COMPUTER_IMAGE,
      network: config.FELIS_COMPUTER_NETWORK,
      nanoCpus: Math.round(config.FELIS_COMPUTER_CPUS * 1e9),
    },
    lan,
    createInstanceDriver(docker, config.FELIS_COMPUTER_IMAGE, { log }),
  );
  const git = createGitBridges({ open: dockerRelay(docker), log });
  // Projects left running by a previous spawner get their Git relay back.
  try {
    for (const projectId of await runningProjects(docker)) git.start(projectId);
  } catch (error) {
    log("Docker does not list the running projects: no Git relay yet.", error);
  }
  return { driver, git };
}

/** Where to connect: the installed server's files, else the pairing's. */
async function linkOf(config: Config): Promise<{ url: string; token: string }> {
  if (config.FELIS_SPAWNER_URL && config.FELIS_SPAWNER_TOKEN_FILE) {
    return {
      url: config.FELIS_SPAWNER_URL,
      token: await waitForToken(config.FELIS_SPAWNER_TOKEN_FILE),
    };
  }
  const device = await loadDeviceConfig();
  if (device) return device;
  log(
    "This computer is not paired: run felis-node pair <code> --server <url>, or set FELIS_SPAWNER_URL and FELIS_SPAWNER_TOKEN_FILE.",
  );
  process.exit(1);
}

async function run(): Promise<void> {
  const env = envSchema.safeParse(process.env);
  if (!env.success) {
    log("Invalid configuration.", env.error.issues);
    process.exit(1);
  }
  const config = env.data;
  const link = await linkOf(config);
  const docker = new Docker(dockerOptions(process.env, homedir()));
  const base = config.FELIS_FOLDER_BASE ?? join(homedir(), "felis");
  // A chosen-folders file means the Mac app drives this node: always folder mode.
  const folderMode =
    config.FELIS_FOLDERS_FILE !== undefined ||
    (config.FELIS_SPAWNER_URL === undefined && !(await dockerAnswers(docker)));
  if (folderMode) {
    log(
      config.FELIS_FOLDERS_FILE === undefined
        ? "Docker is not available: projects run as folders of this computer."
        : "The Mac app chose folders: projects run as folders of this computer.",
    );
  }
  const folderDriver = folderMode
    ? createFolderDriver(base, folderRoots(base, config.FELIS_FOLDERS_FILE))
    : undefined;
  const { driver, git } = folderDriver
    ? { driver: folderDriver, git: noGitBridges }
    : await dockerSetup(docker, config);
  const stopping = new AbortController();
  let shuttingDown = false;
  const stop = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopping.abort();
    void Promise.resolve()
      .then(async () => {
        git.stopAll();
        await folderDriver?.shutdown();
      })
      .catch((error: unknown) => {
        log("Cleaning up on shutdown failed.", error);
      })
      .finally(() => process.exit(0));
  };
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, stop);
  }
  connect({
    ...link,
    driver,
    git,
    log,
    host: config.FELIS_NO_HOST === undefined ? appHostBridge() : undefined,
    signal: stopping.signal,
  });
}

if (process.argv[2] === "pair") await pairCommand(process.argv.slice(3));
else await run();
