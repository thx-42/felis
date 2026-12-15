import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const packageRoots = [root];

for (const group of ["apps", "packages"]) {
  const parent = join(root, group);
  if (!lstatSync(parent, { throwIfNoEntry: false })?.isDirectory()) continue;
  for (const entry of readdirSync(parent, { withFileTypes: true })) {
    if (entry.isDirectory()) packageRoots.push(join(parent, entry.name));
  }
}

for (const packageRoot of packageRoots) {
  for (const directory of [
    "dist",
    "coverage",
    ".vite",
    ".vitest",
    ".vite-temp",
    // The Mac app's staging and packages (D-199).
    ".stage",
    ".stage-server",
    "release",
  ]) {
    rmSync(join(packageRoot, directory), { recursive: true, force: true });
  }
  const modules = join(packageRoot, "node_modules");
  if (lstatSync(modules, { throwIfNoEntry: false })?.isDirectory()) {
    for (const cache of [".vite", ".vitest", ".vite-temp", ".cache"]) {
      rmSync(join(modules, cache), { recursive: true, force: true });
    }
  }
}

execFileSync("git", ["worktree", "prune"], { cwd: root, stdio: "inherit" });
