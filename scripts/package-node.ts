// Packs felis-node for the computer this runs on (D-190): the bundle, the Node
// that runs it and the terminal module, in one archive that needs nothing else.
// Usage: node scripts/package-node.ts <label> <outDir>   (after `pnpm --filter @felis/spawner bundle`)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const [label, outArgument] = process.argv.slice(2);
if (!label || !outArgument) {
  throw new Error(
    "Usage: node scripts/package-node.ts <label> <outDir>, for example v1.2.0 dist/release",
  );
}

const bundle = join(root, "apps/spawner/dist/felis-node.mjs");
if (!existsSync(bundle)) {
  throw new Error(
    "apps/spawner/dist/felis-node.mjs is missing: run `pnpm --filter @felis/spawner bundle` first.",
  );
}

/** The terminal module's version, as the spawner pins it. */
function ptyVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(join(root, "apps/spawner/package.json"), "utf8"),
  );
  const dependencies =
    typeof manifest === "object" &&
    manifest !== null &&
    "dependencies" in manifest
      ? manifest.dependencies
      : undefined;
  const version =
    typeof dependencies === "object" && dependencies !== null
      ? Reflect.get(dependencies, "@lydell/node-pty")
      : undefined;
  if (typeof version !== "string") {
    throw new Error(
      "apps/spawner/package.json no longer pins @lydell/node-pty.",
    );
  }
  return version;
}

const name = `felis-node-${label}-${process.platform}-${process.arch}`;
const out = resolve(outArgument);
const stage = join(out, name);
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

const archive = join(out, `${name}.tar.gz`);
try {
  copyFileSync(bundle, join(stage, "felis-node.mjs"));
  copyFileSync(process.execPath, join(stage, "node"));
  chmodSync(join(stage, "node"), 0o755);
  // A Node that leans on a shared library (Homebrew's, a distribution's) does not travel.
  try {
    execFileSync(join(stage, "node"), ["--version"], {
      stdio: "pipe",
      env: {},
    });
  } catch (error) {
    throw new Error(
      "This Node does not run on its own: pack with the official build from nodejs.org (actions/setup-node), not a packaged one.",
      { cause: error },
    );
  }
  writeFileSync(join(stage, "package.json"), '{"private":true}\n');
  // Installed on the machine that packs, so the right prebuilt binary comes along.
  execFileSync(
    "pnpm",
    [
      "--dir",
      stage,
      "--ignore-workspace",
      "add",
      "--ignore-scripts",
      "--save-exact",
      `@lydell/node-pty@${ptyVersion()}`,
    ],
    { cwd: stage, stdio: "inherit" },
  );
  writeFileSync(
    join(stage, "felis-node"),
    '#!/bin/sh\ndir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$dir/node" "$dir/felis-node.mjs" "$@"\n',
  );
  chmodSync(join(stage, "felis-node"), 0o755);
  execFileSync("tar", ["-czf", archive, "-C", out, name], {
    stdio: "inherit",
  });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
const sum = createHash("sha256").update(readFileSync(archive)).digest("hex");
writeFileSync(`${archive}.sha256`, `${sum}  ${name}.tar.gz\n`);
process.stdout.write(`${archive}\n`);
