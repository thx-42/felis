import { describe, expect, test } from "vitest";
import {
  cpuLimit,
  describeFrom,
  dockerInfoSchema,
  usageFrom,
} from "./machine.ts";

const info = {
  OperatingSystem: "Debian GNU/Linux 12 (bookworm)",
  Architecture: "x86_64",
  NCPU: 8,
  MemTotal: 34_359_738_368,
  ServerVersion: "27.3.1",
  DockerRootDir: "/var/lib/docker",
  Runtimes: { runc: {}, runsc: {} },
};

const sample = {
  load1: 2,
  cpus: 8,
  memTotal: 1024,
  memFree: 256,
  diskBytes: 1000,
  diskFreeBytes: 400,
};

describe("describeFrom", () => {
  test("reports what Docker sees and gVisor when runsc is declared", () => {
    expect(
      describeFrom(dockerInfoSchema.parse(info), { bytes: 512e9 }, true),
    ).toEqual({
      os: "Debian GNU/Linux 12 (bookworm)",
      arch: "x86_64",
      cpus: 8,
      memoryBytes: 34_359_738_368,
      diskBytes: 512e9,
      dockerVersion: "27.3.1",
      gvisor: true,
      lanIsolated: true,
      isolation: "container",
    });
  });

  test("does not claim gVisor without runsc", () => {
    const parsed = dockerInfoSchema.parse({
      ...info,
      Runtimes: { runc: {} },
    });
    expect(describeFrom(parsed, { bytes: 1 }, false).gvisor).toBe(false);
  });

  test("says when the local network rules do not hold", () => {
    const parsed = dockerInfoSchema.parse(info);
    expect(describeFrom(parsed, { bytes: 1 }, false).lanIsolated).toBe(false);
  });

  test("refuses Docker info without a core count", () => {
    const withoutCpus: Record<string, unknown> = { ...info };
    delete withoutCpus.NCPU;
    expect(() => dockerInfoSchema.parse(withoutCpus)).toThrow();
  });
});

describe("usageFrom", () => {
  test("turns the load into a percentage of the cores", () => {
    expect(usageFrom(sample).cpuPercent).toBe(25);
  });

  test("caps the load at all the cores", () => {
    expect(usageFrom({ ...sample, load1: 12 }).cpuPercent).toBe(100);
  });

  test("reports memory and disk in use", () => {
    expect(usageFrom(sample)).toEqual({
      cpuPercent: 25,
      memoryUsedBytes: 768,
      diskUsedBytes: 600,
    });
  });

  test("never reports a negative use", () => {
    expect(
      usageFrom({ ...sample, memFree: 2048, diskFreeBytes: 2000 }),
    ).toMatchObject({ memoryUsedBytes: 0, diskUsedBytes: 0 });
  });
});

test("a computer never asks for more processors than the machine has", async () => {
  const machine = (NCPU: number) => ({ info: () => Promise.resolve({ NCPU }) });
  expect(await cpuLimit(machine(1), 2e9)).toBe(1e9);
  expect(await cpuLimit(machine(8), 2e9)).toBe(2e9);
});
