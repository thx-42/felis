import { statfs } from "node:fs/promises";
import { freemem, loadavg } from "node:os";
import type { SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import { z } from "zod";
import { failed } from "./docker-runtime.ts";
import type { LanGuard } from "./lan-guard.ts";

/** Docker's answer to `info()`, cut to what a machine announces. */
export const dockerInfoSchema = z.object({
  OperatingSystem: z.string(),
  Architecture: z.string(),
  NCPU: z.number().int().positive(),
  MemTotal: z.number().int().nonnegative(),
  ServerVersion: z.string(),
  DockerRootDir: z.string().min(1),
  Runtimes: z.record(z.string(), z.unknown()),
});

export type DockerInfo = z.infer<typeof dockerInfoSchema>;
export type MachineDescription = SpawnerResult<"machine.describe">;
export type MachineUsage = SpawnerResult<"machine.usage">;

type DiskSpace = { bytes: number; freeBytes: number };

type UsageSample = {
  load1: number;
  cpus: number;
  memTotal: number;
  memFree: number;
  diskBytes: number;
  diskFreeBytes: number;
};

/** A processor limit this machine can hold: Docker refuses one above its own. */
export async function cpuLimit(
  docker: Pick<Docker, "info">,
  nanoCpus: number,
): Promise<number> {
  const { NCPU } = dockerInfoSchema
    .pick({ NCPU: true })
    .parse(await docker.info());
  return Math.min(nanoCpus, NCPU * 1e9);
}

/** What the machine is, from Docker's own view and the disk Docker writes to. */
export function describeFrom(
  info: DockerInfo,
  disk: { bytes: number },
  lanIsolated: boolean,
): MachineDescription {
  return {
    os: info.OperatingSystem,
    arch: info.Architecture,
    cpus: info.NCPU,
    memoryBytes: info.MemTotal,
    diskBytes: disk.bytes,
    dockerVersion: info.ServerVersion,
    gvisor: Object.hasOwn(info.Runtimes, "runsc"),
    lanIsolated,
    isolation: "container",
  };
}

/** What is taken now: load against the cores, memory and disk in use. */
export function usageFrom(sample: UsageSample): MachineUsage {
  return {
    cpuPercent: Math.min(100, Math.round((sample.load1 / sample.cpus) * 100)),
    memoryUsedBytes: Math.max(0, sample.memTotal - sample.memFree),
    diskUsedBytes: Math.max(0, sample.diskBytes - sample.diskFreeBytes),
  };
}

async function spaceAt(path: string): Promise<DiskSpace> {
  const stats = await statfs(path);
  return {
    bytes: stats.blocks * stats.bsize,
    freeBytes: stats.bavail * stats.bsize,
  };
}

/** Docker's root disk when it is readable, the root filesystem otherwise. */
async function diskSpace(rootDir: string): Promise<DiskSpace> {
  try {
    return await spaceAt(rootDir);
  } catch {
    try {
      return await spaceAt("/");
    } catch (error) {
      throw failed(`reading the disk at ${rootDir} or /`, error);
    }
  }
}

async function readInfo(docker: Docker): Promise<DockerInfo> {
  try {
    return dockerInfoSchema.parse(await docker.info());
  } catch (error) {
    throw failed("reading Docker's information", error);
  }
}

export async function describeMachine(
  docker: Docker,
  lan: LanGuard,
): Promise<MachineDescription> {
  const info = await readInfo(docker);
  const disk = await diskSpace(info.DockerRootDir);
  return describeFrom(info, disk, await lan.isolated());
}

export async function machineUsage(docker: Docker): Promise<MachineUsage> {
  const info = await readInfo(docker);
  const disk = await diskSpace(info.DockerRootDir);
  return usageFrom({
    load1: loadavg()[0] ?? 0,
    cpus: info.NCPU,
    memTotal: info.MemTotal,
    memFree: freemem(),
    diskBytes: disk.bytes,
    diskFreeBytes: disk.freeBytes,
  });
}
