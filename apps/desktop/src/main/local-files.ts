import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { z } from "zod";

const settingsSchema = z.object({
  port: z.number().int().min(1024).max(65_535),
});

/** Where the instance of this Mac keeps everything (D-201). */
export function localFiles(dir: string) {
  return {
    dir,
    data: join(dir, "data"),
    settings: join(dir, "local.json"),
    runtimes: join(dir, "runtime"),
    setupToken: join(dir, "setup.token"),
    account: join(dir, "account.json"),
    log: join(dir, "server.log"),
  };
}

export type LocalFiles = ReturnType<typeof localFiles>;

/** The instance's folders and journal are ours alone (D-194). */
export async function prepareLocalFiles(files: LocalFiles): Promise<void> {
  await mkdir(files.dir, { recursive: true, mode: 0o700 });
  await mkdir(files.data, { recursive: true, mode: 0o700 });
  await chmod(files.dir, 0o700);
  await chmod(files.data, 0o700);
  await chmod(files.log, 0o600).catch((error: unknown) => {
    if (
      !(error instanceof Error && "code" in error && error.code === "ENOENT")
    ) {
      throw error;
    }
  });
}

const isInUse = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "EADDRINUSE";

/** Whether this Mac's loopback port can be bound right now. */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", (error: unknown) => {
      if (isInUse(error)) resolve(false);
      else reject(error);
    });
    probe.listen(port, "127.0.0.1", () => {
      probe.close(() => resolve(true));
    });
  });
}

/** A free port on this Mac, chosen once and then kept: the address does not change. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === "object" && address !== null
          ? resolve(address.port)
          : reject(new Error("no port was given")),
      );
    });
  });
}

export async function writePort(settings: string, port: number): Promise<void> {
  const temp = `${settings}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(temp, JSON.stringify({ port }), { mode: 0o600 });
  await rename(temp, settings);
}

export async function portOf(settings: string): Promise<number> {
  const stored = await readFile(settings, "utf8").then(
    (text) => {
      try {
        return settingsSchema.safeParse(JSON.parse(text));
      } catch {
        return undefined;
      }
    },
    () => undefined,
  );
  if (stored?.success) return stored.data.port;
  const port = await freePort();
  await writePort(settings, port);
  return port;
}
