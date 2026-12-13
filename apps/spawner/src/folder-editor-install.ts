import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { DriverError } from "./docker-runtime.ts";

const VERSION = "4.150.0";
const releases = "https://github.com/coder/code-server/releases/download";

/** The macOS builds code-server publishes, pinned by SHA-256 (D-171). */
const builds: Record<string, { name: string; sha256: string } | undefined> = {
  arm64: {
    name: `code-server-${VERSION}-macos-arm64`,
    sha256: "5c2c2183b4d4f4e797d8335c5a3b530c1a0e7115aefaa8c8898240249ea792ac",
  },
  x64: {
    name: `code-server-${VERSION}-macos-amd64`,
    sha256: "ffd5e99fd5a053b371c9307b1b93de45bfade8bc23d838400c6748af79a5f598",
  },
};

export type Installing = { done: number; total: number };

type Progress =
  | { state: "running"; installing: Installing }
  | { state: "failed"; detail: string };

const running = new Map<string, Progress>();

function buildOf() {
  const build =
    process.platform === "darwin" ? builds[process.arch] : undefined;
  if (build === undefined) {
    throw new DriverError(
      "BAD_REQUEST",
      `The editor cannot be installed automatically on ${process.platform}/${process.arch}: install code-server yourself (https://coder.com/docs/code-server/install).`,
    );
  }
  return build;
}

/** Where the managed code-server lives once unpacked. */
export function installedBinary(base: string): string {
  return join(
    base,
    "editor",
    "code-server",
    buildOf().name,
    "bin",
    "code-server",
  );
}

async function download(
  url: string,
  sha256: string,
  file: string,
  progress: Installing,
): Promise<void> {
  const response = await fetch(url);
  if (!response.ok || response.body === null) {
    throw new Error(`download HTTP ${response.status}`);
  }
  progress.total = Number(response.headers.get("content-length") ?? 0);
  const hash = createHash("sha256");
  const count = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      hash.update(chunk);
      progress.done += chunk.length;
      next(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    count,
    createWriteStream(file),
  );
  if (hash.digest("hex") !== sha256) {
    throw new Error("the archive is not the expected one (checksum)");
  }
}

async function install(base: string): Promise<void> {
  const build = buildOf();
  const root = join(base, "editor", "code-server");
  const archive = join(root, `${build.name}.download.tar.gz`);
  const aside = join(root, `${build.name}.unpacking`);
  await rm(aside, { recursive: true, force: true });
  await mkdir(aside, { recursive: true });
  const progress: Installing = { done: 0, total: 0 };
  running.set(base, { state: "running", installing: progress });
  await download(
    `${releases}/v${VERSION}/${build.name}.tar.gz`,
    build.sha256,
    archive,
    progress,
  );
  await promisify(execFile)("tar", ["-xzf", archive, "-C", aside]);
  const [folder] = await readdir(aside);
  if (folder === undefined) throw new Error("the archive is empty");
  await rename(join(aside, folder), join(root, build.name));
  await rm(aside, { recursive: true, force: true });
  await rm(archive, { force: true });
}

/**
 * The managed code-server's path once installed. Otherwise starts the
 * download in the background (once) and says how far it is: the caller asks
 * again. A failed download is reported once, then can be tried again.
 */
export async function ensureEditorInstalled(
  base: string,
): Promise<{ binary: string } | { installing: Installing }> {
  const binary = installedBinary(base);
  if (await stat(binary).catch(() => undefined)) {
    running.delete(base);
    return { binary };
  }
  const current = running.get(base);
  if (current?.state === "failed") {
    running.delete(base);
    throw new DriverError(
      "DOCKER_FAILED",
      `The editor could not be downloaded: ${current.detail}. Check the connection, then open the editor again.`,
    );
  }
  if (current === undefined) {
    const start: Installing = { done: 0, total: 0 };
    running.set(base, { state: "running", installing: start });
    void install(base).catch((error: unknown) => {
      running.set(base, {
        state: "failed",
        detail: error instanceof Error ? error.message : String(error),
      });
    });
    return { installing: start };
  }
  return { installing: current.installing };
}
