import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DriverError } from "./docker-runtime.ts";
import { createFolderDriver } from "./folder-driver.ts";
import { folderRoots } from "./folder-roots.ts";

let base: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "felis-folder-driver-"));
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function folderDriver() {
  return createFolderDriver(base, folderRoots(base));
}

describe("folder driver", () => {
  test("describes a folder machine", async () => {
    const driver = folderDriver();
    const description = await driver.describe();
    expect(description).toMatchObject({
      isolation: "folder",
      gvisor: false,
      dockerVersion: "",
    });
    expect(description.cpus).toBeGreaterThan(0);
    expect(description.diskBytes).toBeGreaterThan(0);
    expect(await driver.list()).toEqual([]);
  });

  test("reports what the machine uses", async () => {
    const usage = await folderDriver().usage();
    expect(usage.cpuPercent).toBeGreaterThanOrEqual(0);
    expect(usage.memoryUsedBytes).toBeGreaterThanOrEqual(0);
    expect(usage.diskUsedBytes).toBeGreaterThanOrEqual(0);
  });

  test("refuses a desktop computer", async () => {
    const driver = folderDriver();
    await expect(driver.start("desk-1", 2 ** 30, true)).rejects.toBeInstanceOf(
      DriverError,
    );
    await expect(driver.start("desk-1", 2 ** 30, true)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
