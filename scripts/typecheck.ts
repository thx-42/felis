// Runs TypeScript checks for every workspace project with incremental caches,
// skipping per-package pnpm startup overhead. Small projects run in parallel;
// large projects run in parallel only when warm caches exist (~320 MB each),
// staying sequential when cold so peak memory stays bounded on an 8 GB machine.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dropStaleTypes } from "./type-cache.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const cacheDir = join(root, "node_modules", ".cache", "tsc");
const bin = (name: string) =>
  join(
    root,
    "node_modules",
    ".bin",
    process.platform === "win32" ? `${name}.cmd` : name,
  );
const tscBin = bin("tsc");

type Project = readonly [name: string, tsconfig: string];

const smallProjects: readonly Project[] = [
  ["root", "tsconfig.json"],
  ["shared", "packages/shared/tsconfig.json"],
  ["web-sw", "apps/web/tsconfig.sw.json"],
  ["spawner", "apps/spawner/tsconfig.json"],
  ["desktop-renderer", "apps/desktop/tsconfig.renderer.json"],
];

const largeProjects: readonly Project[] = [
  ["server", "apps/server/tsconfig.json"],
  ["web", "apps/web/tsconfig.json"],
  ["desktop", "apps/desktop/tsconfig.json"],
];

function run(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

const cacheOf = (name: string) => join(cacheDir, `${name}.tsbuildinfo`);

function checkProject([name, tsconfig]: Project): Promise<number> {
  return run(tscBin, [
    "-p",
    tsconfig,
    "--incremental",
    "--tsBuildInfoFile",
    cacheOf(name),
  ]);
}

mkdirSync(cacheDir, { recursive: true });
for (const [name, tsconfig] of [...smallProjects, ...largeProjects]) {
  const sources = join(root, dirname(tsconfig), "src");
  if (existsSync(sources)) dropStaleTypes(cacheOf(name), sources);
}

const biome = process.argv.includes("--with-biome")
  ? run(bin("biome"), ["ci"])
  : Promise.resolve(0);

const licenses = process.argv.includes("--with-licenses")
  ? run(process.execPath, [join(root, "scripts", "licenses.ts")])
  : Promise.resolve(0);

// On CI runners (16 GB RAM), run large projects in parallel even when cold.
const parallelLarge =
  process.env.CI === "true" ||
  largeProjects.every(([name]) => existsSync(cacheOf(name)));

const smallDone = Promise.all(smallProjects.map(checkProject));
let largeCodes: number[];
if (parallelLarge) {
  largeCodes = await Promise.all(largeProjects.map(checkProject));
} else {
  largeCodes = [];
  for (const project of largeProjects) {
    const code = await checkProject(project);
    largeCodes.push(code);
    if (code !== 0) break;
  }
}

const codes = [
  ...(await smallDone),
  ...largeCodes,
  await biome,
  await licenses,
];
if (codes.some((code) => code !== 0)) process.exit(1);
