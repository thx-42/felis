import type { ComputerState, SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import type {
  Container,
  ContainerCreateOptions,
  ContainerInfo,
} from "dockerode";
import {
  execInComputer,
  readComputerFile,
  writeComputerFile,
} from "./docker-files.ts";
import {
  DriverError,
  ensureVolume,
  failed,
  HOME,
  notFound,
  removeVolume,
  stateFromInspect,
  stateFromStatus,
  statusCodeOf,
} from "./docker-runtime.ts";
import type { InstanceDriver } from "./instance/instance-driver.ts";
import type { LanGuard } from "./lan-guard.ts";
import { describeMachine, machineUsage } from "./machine.ts";
import {
  assertComputerId,
  COMPUTER_LABEL,
  computerLabels,
  containerName,
  isValidComputerId,
  mcpVolumeName,
  volumeName,
} from "./names.ts";
import { removeIfOutdated } from "./outdated.ts";
import { openPortTunnel } from "./port-tunnel.ts";
import { openProcess } from "./process.ts";
import { createProjectDriver } from "./project-driver.ts";
import { openScreen } from "./screen.ts";
import { openTerminal, resizeTerminal } from "./terminal.ts";

export { DriverError, type DriverErrorCode } from "./docker-runtime.ts";

export type DriverOptions = {
  image: string;
  network: string;
  memoryBytes: number;
  nanoCpus: number;
};

type Context = { docker: Docker; options: DriverOptions };

type ListEntry = { computerId: string; state: ComputerState };

type StartResult = Promise<SpawnerResult<"computer.start">>;
type StopResult = Promise<SpawnerResult<"computer.stop">>;
type RemoveResult = Promise<SpawnerResult<"computer.remove">>;
type InspectResult = Promise<SpawnerResult<"computer.inspect">>;

const SHM_SIZE = 1024 * 1024 * 1024;

function containerConfig(
  computerId: string,
  options: DriverOptions,
): ContainerCreateOptions {
  return {
    name: containerName(computerId),
    Image: options.image,
    Labels: computerLabels(computerId),
    WorkingDir: HOME,
    HostConfig: {
      Binds: [
        `${volumeName(computerId)}:${HOME}`,
        `${mcpVolumeName(computerId)}:/home/mcp`,
      ],
      NetworkMode: options.network,
      Memory: options.memoryBytes,
      NanoCpus: options.nanoCpus,
      ShmSize: SHM_SIZE,
      SecurityOpt: ["no-new-privileges"],
      RestartPolicy: { Name: "no" },
    },
  };
}

async function ensureContainer(
  docker: Docker,
  computerId: string,
  options: DriverOptions,
): Promise<Container> {
  const container = docker.getContainer(containerName(computerId));
  try {
    const info = await container.inspect();
    const gone = await removeIfOutdated(docker, container, info, options.image);
    if (!gone) return container;
  } catch (error) {
    if (error instanceof DriverError) throw error;
    if (statusCodeOf(error) !== 404) {
      throw failed("l'inspection du conteneur", error);
    }
  }
  try {
    return await docker.createContainer(containerConfig(computerId, options));
  } catch (error) {
    if (statusCodeOf(error) === 409) {
      return docker.getContainer(containerName(computerId));
    }
    throw failed("creating the container", error);
  }
}

async function listComputers(docker: Docker): Promise<ListEntry[]> {
  let containers: ContainerInfo[];
  try {
    containers = await docker.listContainers({
      all: true,
      filters: { label: [COMPUTER_LABEL] },
    });
  } catch (error) {
    throw failed("la liste des conteneurs", error);
  }
  return containers.flatMap((container) => {
    const computerId = container.Labels[COMPUTER_LABEL];
    if (!computerId || !isValidComputerId(computerId)) return [];
    return [{ computerId, state: stateFromStatus(container.State) }];
  });
}

async function startComputer(
  context: Context,
  computerId: string,
): StartResult {
  assertComputerId(computerId);
  const labels = computerLabels(computerId);
  await Promise.all([
    ensureVolume(context.docker, volumeName(computerId), labels),
    ensureVolume(context.docker, mcpVolumeName(computerId), labels),
  ]);
  const container = await ensureContainer(
    context.docker,
    computerId,
    context.options,
  );
  try {
    await container.start();
  } catch (error) {
    if (statusCodeOf(error) !== 304) {
      throw failed("starting the container", error);
    }
  }
  return { state: "running" };
}

async function stopComputer(docker: Docker, computerId: string): StopResult {
  const container = docker.getContainer(containerName(computerId));
  try {
    await container.inspect();
  } catch (error) {
    if (statusCodeOf(error) === 404) return { state: "absent" };
    throw failed("l'inspection du conteneur", error);
  }
  try {
    await container.stop({ t: 10 });
  } catch (error) {
    if (statusCodeOf(error) !== 304) {
      throw failed("stopping the container", error);
    }
  }
  return { state: "stopped" };
}

async function removeComputer(
  docker: Docker,
  computerId: string,
  keepFiles: boolean,
): RemoveResult {
  const container = docker.getContainer(containerName(computerId));
  try {
    await container.remove({ force: true });
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("la suppression du conteneur", error);
    }
  }
  if (!keepFiles) {
    await Promise.all([
      removeVolume(docker, volumeName(computerId)),
      removeVolume(docker, mcpVolumeName(computerId)),
    ]);
  }
  return { state: "absent" };
}

async function inspectComputer(
  docker: Docker,
  computerId: string,
): InspectResult {
  try {
    const info = await docker.getContainer(containerName(computerId)).inspect();
    return {
      state: stateFromInspect(info),
      memoryBytes: info.HostConfig.Memory,
    };
  } catch (error) {
    if (statusCodeOf(error) === 404) throw notFound(computerId);
    throw failed("l'inspection du conteneur", error);
  }
}

export function createDockerDriver(
  docker: Docker,
  options: DriverOptions,
  lan: LanGuard,
  instance: InstanceDriver,
) {
  const context: Context = { docker, options };
  return {
    /** felis's own containers (D-237). */
    instance,
    projects: createProjectDriver(docker, lan),
    list: () => listComputers(context.docker),
    describe: () => describeMachine(context.docker, lan),
    usage: () => machineUsage(context.docker),
    start: (computerId: string) => startComputer(context, computerId),
    stop: (computerId: string) => stopComputer(context.docker, computerId),
    remove: (computerId: string, keepFiles: boolean) =>
      removeComputer(context.docker, computerId, keepFiles),
    inspect: (computerId: string) =>
      inspectComputer(context.docker, computerId),
    exec: (input: Parameters<typeof execInComputer>[1]) =>
      execInComputer(context.docker, input),
    readFile: (input: Parameters<typeof readComputerFile>[1]) =>
      readComputerFile(context.docker, input),
    writeFile: (input: Parameters<typeof writeComputerFile>[1]) =>
      writeComputerFile(context.docker, input),
    openProcess: (input: Parameters<typeof openProcess>[1]) =>
      openProcess(context.docker, input),
    openScreen: (input: Parameters<typeof openScreen>[1]) =>
      openScreen(context.docker, input),
    openTerminal: (input: Parameters<typeof openTerminal>[1]) =>
      openTerminal(context.docker, input),
    openPortTunnel: (input: Parameters<typeof openPortTunnel>[1]) =>
      openPortTunnel(context.docker, input),
    resizeTerminal,
  };
}

export type DockerDriver = ReturnType<typeof createDockerDriver>;
