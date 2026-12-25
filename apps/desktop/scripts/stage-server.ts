// Assembles felis's server for the Mac app in .stage-server/ (D-201): the same
// layout as the Docker image, run by the app with Electron's own Node.
// Usage: pnpm --filter @felis/web build && node scripts/stage-server.ts
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const desktop = fileURLToPath(new URL("..", import.meta.url));
const repo = join(desktop, "..", "..");
const out = join(desktop, ".stage-server");
rmSync(out, { recursive: true, force: true });

const web = join(repo, "apps", "web", "dist");
if (!existsSync(join(web, "index.html"))) {
  throw new Error("Build the web app first: pnpm --filter @felis/web build");
}

// The workspace's manifests, so pnpm installs exactly the server's locked dependencies.
for (const file of [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "patches",
  "apps/server/package.json",
  "apps/web/package.json",
  "apps/spawner/package.json",
  "packages/shared/package.json",
]) {
  mkdirSync(join(out, file, ".."), { recursive: true });
  cpSync(join(repo, file), join(out, file), { recursive: true });
}
execFileSync(
  "pnpm",
  [
    "install",
    "--prod",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--filter",
    "@felis/server...",
    "--config.node-linker=hoisted",
  ],
  { cwd: out, stdio: "inherit" },
);

// Node runs no TypeScript inside node_modules: the shared package goes in as one JS file.
const shared = join(out, "node_modules", "@felis", "shared");
rmSync(shared, { recursive: true, force: true });
mkdirSync(shared, { recursive: true });
await build({
  entryPoints: [join(repo, "packages", "shared", "src", "index.ts")],
  outfile: join(shared, "index.js"),
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
});
writeFileSync(
  join(shared, "package.json"),
  `${JSON.stringify({ name: "@felis/shared", type: "module", exports: { ".": "./index.js" } })}\n`,
);

// The server's code, without its tests, and the pages it serves.
cpSync(
  join(repo, "apps", "server", "src"),
  join(out, "apps", "server", "src"),
  {
    recursive: true,
    filter: (path) =>
      !/\.test\.tsx?$/.test(path) &&
      !path.includes("/e2e") &&
      !path.endsWith("/testing"),
  },
);
cpSync(
  join(repo, "apps", "server", "drizzle"),
  join(out, "apps", "server", "drizzle"),
  { recursive: true },
);
cpSync(web, join(out, "apps", "web", "dist"), { recursive: true });
rmSync(join(out, "packages"), { recursive: true, force: true });
rmSync(join(out, "patches"), { recursive: true, force: true });

// What the Docker image drops too: build tools, types, the workspace's own links,
// and Codex's voice files, which felis does not use. esbuild stays: the server
// compiles the agents' apps with it (D-234).
const modules = join(out, "node_modules");
for (const path of [
  "@esbuild-kit",
  "drizzle-kit",
  "@types",
  "react",
  "react-dom",
  "better-sqlite3/deps",
  "@felis/server",
  "@felis/spawner",
  "@felis/web",
]) {
  rmSync(join(modules, path), { recursive: true, force: true });
}
const openai = join(modules, "@openai");
for (const name of existsSync(openai) ? readdirSync(openai) : []) {
  const vendor = join(openai, name, "vendor");
  for (const target of existsSync(vendor) ? readdirSync(vendor) : []) {
    rmSync(join(vendor, target, "codex-resources", "voice"), {
      recursive: true,
      force: true,
    });
  }
}
// No command links, and no link left pointing at what was removed: codesign
// refuses an app with a broken link inside.
function prune(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.name === ".bin") rmSync(path, { recursive: true, force: true });
    else if (entry.isSymbolicLink() && !existsSync(path)) rmSync(path);
    else if (entry.isDirectory()) prune(path);
  }
}
prune(out);
if (process.platform === "linux" && existsSync(join(desktop, "digests"))) {
  const digest = (name: string) =>
    readFileSync(join(desktop, "digests", name), "utf8").trim();
  writeFileSync(
    join(out, ".felis-images.json"),
    JSON.stringify({
      felis: digest("felis"),
      computer: digest("felis-computer"),
    }),
  );
}
process.stdout.write(`staged the server in ${out}\n`);
