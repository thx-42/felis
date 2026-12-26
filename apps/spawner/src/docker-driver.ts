import type { ComputerState, SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import type {
  Container,
  ContainerCreateOptions,
  ContainerInfo,
} from "dockerode";
import { ensureImage } from "./computer-image.ts";
import { ensureComputerNetwork } from "./computer-network.ts";
import { execIn, readFileIn, writeFileIn } from "./docker-files.ts";
import {
  DriverError,
  ensureVolume,
  failed,
  notFound,
  removeVolume,
  stateFromInspect,
  stateFromStatus,
  statusCodeOf,
} from "./docker-runtime.ts";
import type { InstanceDriver } from "./instance/instance-driver.ts";
import type { LanGuard } from "./lan-guard.ts";
import { cpuLimit, describeMachine, machineUsage } from "./machine.ts";
import {
  assertComputerId,
  COMPUTER_LABEL,
  computerLabels,
  containerName,
  isValidComputerId,
  mcpVolumeName,
  seatsVolumeName,
  volumeName,
} from "./names.ts";
import { removeIfOutdated } from "./outdated.ts";
import { openPortTunnel } from "./port-tunnel.ts";
import { openProcess } from "./process.ts";
import { createProjectDriver } from "./project-driver.ts";
import { openScreen } from "./screen.ts";
import { seatUsage } from "./seat-usage.ts";
import { filesOf, type SeatTarget, sleepSeats } from "./seats.ts";
import { openTerminal, resizeTerminal } from "./terminal.ts";

export { DriverError, type DriverErrorCode } from "./docker-runtime.ts";

export type DriverOptions = {
  image: string;
  /** Where the computers allowed on the local network are. */
  network: string;
  nanoCpus: number;
};

type Context = { docker: Docker; options: DriverOptions; lan: LanGuard };

type ListEntry = { computerId: string; state: ComputerState };

type StartResult = Promise<SpawnerResult<"computer.start">>;
type StopResult = Promise<SpawnerResult<"computer.stop">>;
type RemoveResult = Promise<SpawnerResult<"computer.remove">>;
type InspectResult = Promise<SpawnerResult<"computer.inspect">>;

const SHM_SIZE = 1024 * 1024 * 1024;

function containerConfig(
  computerId: string,
  options: DriverOptions,
  memoryBytes: number,
): ContainerCreateOptions {
  return {
    name: containerName(computerId),
    Image: options.image,
    Labels: computerLabels(computerId),
    HostConfig: {
      Binds: [
        `${volumeName(computerId)}:/shared`,
        `${seatsVolumeName(computerId)}:/seats`,
        `${mcpVolumeName(computerId)}:/legacy-mcp`,
      ],
      NetworkMode: options.network,
      Memory: memoryBytes,
      NanoCpus: options.nanoCpus,
      ShmSize: SHM_SIZE,
      SecurityOpt: ["no-new-privileges"],
      RestartPolicy: { Name: "no" },
    },
  };
}

/** Swap goes with it: Docker refuses a memory above the swap it had. */
async function setMemory(container: Container, bytes: number): Promise<void> {
  try {
    await container.update({ Memory: bytes, MemorySwap: bytes * 2 });
  } catch (error) {
    throw failed("changing the computer's memory", error);
  }
}

async function ensureContainer(
  docker: Docker,
  computerId: string,
  options: DriverOptions,
  memoryBytes: number,
): Promise<Container> {
  // Compare against the requested image only once the background pull finishes.
  await ensureImage(docker, options.image);
  const container = docker.getContainer(containerName(computerId));
  try {
    const info = await container.inspect();
    const gone = await removeIfOutdated(docker, container, info, options);
    if (!gone) {
      if (info.HostConfig.Memory !== memoryBytes) {
        await setMemory(container, memoryBytes);
      }
      return container;
    }
  } catch (error) {
    if (error instanceof DriverError) throw error;
    if (statusCodeOf(error) !== 404) {
      throw failed("inspecting the container", error);
    }
  }
  try {
    const nanoCpus = await cpuLimit(docker, options.nanoCpus);
    return await docker.createContainer(
      containerConfig(computerId, { ...options, nanoCpus }, memoryBytes),
    );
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
    throw failed("listing the containers", error);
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
  memoryBytes: number,
  localNetwork: boolean,
): StartResult {
  assertComputerId(computerId);
  // The local network rules are tried again first, until they hold (D-156).
  if (!localNetwork) await context.lan.ensure();
  const network = await ensureComputerNetwork(
    context.docker,
    localNetwork,
    context.options.network,
  );
  const labels = computerLabels(computerId);
  await Promise.all([
    ensureVolume(context.docker, volumeName(computerId), labels),
    ensureVolume(context.docker, seatsVolumeName(computerId), labels),
    ensureVolume(context.docker, mcpVolumeName(computerId), labels),
  ]);
  const container = await ensureContainer(
    context.docker,
    computerId,
    { ...context.options, network },
    memoryBytes,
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
    throw failed("inspecting the container", error);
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
      throw failed("removing the container", error);
    }
  }
  if (!keepFiles) {
    await Promise.all([
      removeVolume(docker, volumeName(computerId)),
      removeVolume(docker, seatsVolumeName(computerId)),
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
    throw failed("inspecting the container", error);
  }
}

export function createDockerDriver(
  docker: Docker,
  options: DriverOptions,
  lan: LanGuard,
  instance: InstanceDriver,
) {
  const context: Context = { docker, options, lan };
  return {
    /** felis's own containers (D-237). */
    instance,
    projects: createProjectDriver(docker, lan),
    list: () => listComputers(context.docker),
    describe: () => describeMachine(context.docker, lan),
    usage: () => machineUsage(context.docker),
    start: (computerId: string, memoryBytes: number, localNetwork: boolean) =>
      startComputer(context, computerId, memoryBytes, localNetwork),
    stop: (computerId: string) => stopComputer(context.docker, computerId),
    remove: (computerId: string, keepFiles: boolean) =>
      removeComputer(context.docker, computerId, keepFiles),
    inspect: (computerId: string) =>
      inspectComputer(context.docker, computerId),
    sleep: (computerId: string, seats: number[]) =>
      sleepSeats(context.docker, computerId, seats),
    seatUsage: (computerId: string) => seatUsage(context.docker, computerId),
    exec: async (input: SeatTarget & Parameters<typeof execIn>[1]) =>
      execIn(await filesOf(context.docker, input), input),
    readFile: async (input: SeatTarget & Parameters<typeof readFileIn>[1]) =>
      readFileIn(await filesOf(context.docker, input), input),
    writeFile: async (input: SeatTarget & Parameters<typeof writeFileIn>[1]) =>
      writeFileIn(await filesOf(context.docker, input), input),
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
