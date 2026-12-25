import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { AppError } from "../../errors.ts";
import {
  opencodeArchives,
  opencodeDownloads,
  opencodeVersion,
} from "./release.ts";

const run = promisify(execFile);
const downloadMs = 10 * 60_000;

export type OpencodeCli = {
  /** The program and its first arguments; downloads it the first time. */
  command(): Promise<string[]>;
  /** The free models OpenCode offers without an account. */
  models(): Promise<string[]>;
};

/** The whole environment of an OpenCode process: none of ours leaks into it. */
export function opencodeEnv(home: string, cache = home) {
  return {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    LANG: "C.UTF-8",
    HOME: home,
    XDG_DATA_HOME: join(home, "data"),
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_STATE_HOME: join(home, "state"),
    XDG_CACHE_HOME: join(cache, "cache"),
    OPENCODE_CONFIG_CONTENT: JSON.stringify({ autoupdate: false }),
  };
}

type Archive = { file: string; sha256: string };

/** Fetches the archive, refuses any other content than the pinned one, unpacks it. */
export async function install(
  root: string,
  archive: Archive,
  from = opencodeDownloads,
): Promise<string> {
  const target = join(root, opencodeVersion);
  const binary = join(target, "opencode");
  if (existsSync(binary)) return binary;
  await mkdir(root, { recursive: true, mode: 0o700 });
  // Unpacked aside, then moved whole: a cut download never looks installed.
  const aside = await mkdtemp(join(root, "download-"));
  try {
    const path = join(aside, archive.file);
    const response = await fetch(`${from}/${archive.file}`, {
      headers: { "user-agent": "felis" },
      signal: AbortSignal.timeout(downloadMs),
    });
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
    const digest = createHash("sha256");
    await pipeline(createReadStream(path), digest);
    if (digest.digest("hex") !== archive.sha256) {
      throw new Error("the archive is not the expected one");
    }
    const unpacked = join(aside, "unpacked");
    await mkdir(unpacked);
    // macOS's tar reads zip archives too.
    await run("tar", ["-xf", path, "-C", unpacked]);
    await rm(target, { recursive: true, force: true });
    await rename(unpacked, target);
    return binary;
  } catch (cause) {
    throw new AppError(
      "OPENCODE_DOWNLOAD_FAILED",
      "providers:errors.opencodeDownload",
      { cause },
    );
  } finally {
    await rm(aside, { recursive: true, force: true });
  }
}

const prefix = "opencode/";

/** Kept with its conversations private (no retention): what one starts with. */
const firstModel = "hy4-flash-free";

export function freeModelsIn(output: string): string[] {
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length))
    .sort((a, b) => Number(b === firstModel) - Number(a === firstModel));
}

function createOpencodeCli(input: {
  dataDir: string;
  command: string[] | undefined;
}): OpencodeCli {
  const root = join(input.dataDir, "opencode");
  let installing: Promise<string> | undefined;
  async function command(): Promise<string[]> {
    if (input.command) return input.command;
    const archive = opencodeArchives[`${process.platform}-${process.arch}`];
    if (!archive) {
      throw new AppError(
        "OPENCODE_UNSUPPORTED",
        "providers:errors.opencodeUnsupported",
      );
    }
    installing ??= install(root, archive);
    try {
      return [await installing];
    } catch (error) {
      // The next try downloads again.
      installing = undefined;
      throw error;
    }
  }
  return {
    command,
    async models() {
      const [file = "", ...args] = await command();
      const home = join(root, "home");
      await mkdir(home, { recursive: true, mode: 0o700 });
      const { stdout } = await run(file, [...args, "models", "--standalone"], {
        cwd: home,
        env: opencodeEnv(home, root),
        timeout: 60_000,
      }).catch((cause: unknown) => {
        throw new AppError(
          "PROVIDER_UNREACHABLE",
          "providers:errors.providerUnreachable",
          { cause },
        );
      });
      const models = freeModelsIn(stdout);
      if (models.length === 0) {
        throw new AppError(
          "PROVIDER_UNREACHABLE",
          "providers:errors.providerUnreachable",
        );
      }
      return models;
    },
  };
}

const clis = new Map<string, OpencodeCli>();

/**
 * OpenCode's own program, for its free models: it alone may use them (D-410).
 * One per data folder, so that it is downloaded once.
 */
export function opencodeOf(
  dataDir: string,
  /** Another program, for tests: given before the first use. */
  command?: string[],
): OpencodeCli {
  const known = clis.get(dataDir);
  if (known) return known;
  const created = createOpencodeCli({ dataDir, command });
  clis.set(dataDir, created);
  return created;
}
