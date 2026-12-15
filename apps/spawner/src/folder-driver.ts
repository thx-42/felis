import { mkdir, statfs } from "node:fs/promises";
import { arch, cpus, freemem, loadavg, release, totalmem, type } from "node:os";
import type { DockerDriver } from "./docker-driver.ts";
import { DriverError } from "./docker-runtime.ts";
import { createFolderProjects } from "./folder-projects.ts";
import type { FolderRoots } from "./folder-roots.ts";
import {
  closeFolderTerminals,
  openFolderTerminal,
  resizeFolderTerminal,
} from "./folder-terminal.ts";
import { openFolderTunnel } from "./folder-tunnel.ts";
import { noInstance } from "./instance/instance-driver.ts";
import { usageFrom } from "./machine.ts";

type DiskSpace = { bytes: number; freeBytes: number };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The disk the project folders live on; the base is made if it does not exist. */
async function diskSpace(base: string): Promise<DiskSpace> {
  try {
    await mkdir(base, { recursive: true });
    const stats = await statfs(base);
    return {
      bytes: stats.blocks * stats.bsize,
      freeBytes: stats.bavail * stats.bsize,
    };
  } catch (error) {
    throw new DriverError(
      "DOCKER_FAILED",
      `Cannot read the disk at "${base}": ${messageOf(error)}. Check the folder permissions.`,
    );
  }
}

async function needDocker(): Promise<never> {
  throw new DriverError(
    "BAD_REQUEST",
    "Desktop computers need Docker: install Docker on this machine to run them.",
  );
}

/** A driver for a computer without Docker: its projects are folders of this machine. */
export function createFolderDriver(
  base: string,
  roots: FolderRoots,
): DockerDriver & { shutdown(): Promise<void> } {
  const projects = createFolderProjects(base, roots);
  return {
    shutdown: async () => {
      closeFolderTerminals();
      await projects.shutdown();
    },
    instance: noInstance,
    projects,
    list: async () => [],
    describe: async () => {
      const disk = await diskSpace(base);
      return {
        os: `${type()} ${release()}`,
        arch: arch(),
        cpus: cpus().length,
        memoryBytes: totalmem(),
        diskBytes: disk.bytes,
        dockerVersion: "",
        gvisor: false,
        lanIsolated: false,
        isolation: "folder",
      };
    },
    usage: async () => {
      const disk = await diskSpace(base);
      return usageFrom({
        load1: loadavg()[0] ?? 0,
        cpus: cpus().length,
        memTotal: totalmem(),
        memFree: freemem(),
        diskBytes: disk.bytes,
        diskFreeBytes: disk.freeBytes,
      });
    },
    start: needDocker,
    stop: needDocker,
    remove: needDocker,
    inspect: needDocker,
    exec: needDocker,
    readFile: needDocker,
    writeFile: needDocker,
    sleep: needDocker,
    seatUsage: needDocker,
    openProcess: needDocker,
    openScreen: needDocker,
    openTerminal: async (input) =>
      openFolderTerminal(await projects.launch(input.projectId), input),
    resizeTerminal: resizeFolderTerminal,
    openPortTunnel: async (input) => {
      await projects.launch(input.projectId);
      return openFolderTunnel(input);
    },
  };
}
