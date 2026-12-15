import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { arch, hostname, type as osType, release } from "node:os";
import { join } from "node:path";
import { devicePairedSchema, machinePairingSchema } from "@felis/shared";
import { z } from "zod";

/** What linking left for the next launches (D-196). */
const linkSchema = z.object({
  origin: z.string(),
  machineId: z.string(),
});

export type MacLink = z.infer<typeof linkSchema>;

export class LinkError extends Error {
  readonly code: "not-admin" | "unreachable";

  constructor(code: "not-admin" | "unreachable") {
    super(code);
    this.code = code;
  }
}

/** One folder per instance: its link, the token felis-node reads, the chosen folders. */
export function macDir(userData: string, origin: string): string {
  const key = createHash("sha256").update(origin).digest("hex").slice(0, 16);
  return join(userData, "macs", key);
}

/** Keep local pairing independent of the listening port, including older installs. */
export const localMacDir = (userData: string) =>
  join(userData, "macs", "local");

export async function migrateLocalLink(userData: string, origin: string) {
  const local = localMacDir(userData);
  const old = macDir(userData, origin);
  if (!existsSync(local) && existsSync(old)) await rename(old, local);
}

export const macFiles = (dir: string) => ({
  link: join(dir, "link.json"),
  token: join(dir, "token"),
  folders: join(dir, "folders.json"),
  projects: join(dir, "projects"),
});

export async function loadLink(dir: string): Promise<MacLink | undefined> {
  const raw = await readFile(macFiles(dir).link, "utf8").catch(
    (error: unknown) => {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return undefined;
      }
      throw error;
    },
  );
  return raw === undefined ? undefined : linkSchema.parse(JSON.parse(raw));
}

async function post(
  url: URL,
  headers: Record<string, string>,
  body: unknown,
): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  } catch {
    throw new LinkError("unreachable");
  }
}

/**
 * Makes this Mac a machine of the instance, as `felis-node pair` does
 * (D-174), but with the person's session instead of a pasted code.
 */
export async function linkMac(input: {
  dir: string;
  origin: string;
  bearer: string;
  computerName: string;
}): Promise<MacLink> {
  const { origin } = input;
  const opened = await post(
    new URL("/api/machines/pairing", origin),
    { authorization: `Bearer ${input.bearer}`, origin },
    {},
  );
  if (opened.status === 403) throw new LinkError("not-admin");
  if (!opened.ok) throw new LinkError("unreachable");
  const { code } = machinePairingSchema.parse(await opened.json());
  const paired = await post(
    new URL("/spawner/pair", origin),
    {},
    {
      code,
      name: input.computerName || hostname(),
      os: `${osType()} ${release()}`,
      arch: arch(),
    },
  );
  if (!paired.ok) throw new LinkError("unreachable");
  const { machineId, token } = devicePairedSchema.parse(await paired.json());
  const files = macFiles(input.dir);
  await mkdir(input.dir, { recursive: true, mode: 0o700 });
  await writeFile(files.token, token, { mode: 0o600 });
  await chmod(files.token, 0o600);
  const link: MacLink = { origin, machineId };
  await writeFile(files.link, `${JSON.stringify(link)}\n`, { mode: 0o600 });
  return link;
}

/** `https://host` becomes the spawner socket `wss://host/spawner`. */
export function spawnerUrl(origin: string): string {
  const url = new URL("/spawner", origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}
