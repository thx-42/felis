import { execFile } from "node:child_process";
import { mkdir, readdir, rm, statfs } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Places } from "./plan.ts";

const run = promisify(execFile);
/** Left free on the disk after the copy, for felis to go on. */
const spareBytes = 200 * 1024 * 1024;

const copyOf = (places: Places) => join(places.backup, "data");

async function sizeOf(folder: string): Promise<number> {
  const { stdout } = await run("du", ["-sk", folder]);
  return Number.parseInt(stdout, 10) * 1024;
}

/** Whether the disk can hold a copy of the data, the previous one removed. */
export async function hasRoom(places: Places): Promise<boolean> {
  await mkdir(copyOf(places), { recursive: true });
  const disk = await statfs(places.backup);
  const free = disk.bavail * disk.bsize + (await sizeOf(copyOf(places)));
  return free > (await sizeOf(places.data)) + spareBytes;
}

/** Owners, dates and links kept: `cp -a`, which Node's own copy does not do. */
const copy = (from: string, to: string) =>
  run("cp", ["-a", `${from}/.`, to], { maxBuffer: 10 * 1024 * 1024 });

/** Copies the data aside; felis must be stopped. Only the last copy is kept. */
export async function copyData(places: Places): Promise<void> {
  await rm(copyOf(places), { recursive: true, force: true });
  await mkdir(copyOf(places), { recursive: true });
  await copy(places.data, copyOf(places));
}

/** Puts the copy back in place of what the new version made of the data. */
export async function restoreData(places: Places): Promise<void> {
  for (const entry of await readdir(places.data)) {
    await rm(join(places.data, entry), { recursive: true, force: true });
  }
  await copy(copyOf(places), places.data);
}
