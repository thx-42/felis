// Assembles the app for electron-builder in .stage/: the bundles, the pages and the
// assets. electron-builder adds the native modules, the only dependencies (D-199).
// Usage: node scripts/build.ts && node scripts/stage.ts
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const stage = join(root, ".stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage);
const own = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  version: string;
  description: string;
};
writeFileSync(
  join(stage, "package.json"),
  `${JSON.stringify({ name: "felis", desktopName: "felis.desktop", productName: "felis", version: process.env.FELIS_VERSION ?? own.version, description: own.description, main: "dist/main.cjs", author: "felis" }, null, 2)}\n`,
);
cpSync(join(root, "dist"), join(stage, "dist"), { recursive: true });
cpSync(join(root, "assets"), join(stage, "assets"), { recursive: true });
cpSync(join(root, "src", "renderer"), join(stage, "src", "renderer"), {
  recursive: true,
  // The pages' scripts are already bundled in dist/.
  filter: (path) => !path.endsWith(".ts"),
});
// The release writes our update key into the app (D-199); a local build has none.
const updateKey = process.env.FELIS_UPDATE_PUBLIC_KEY;
if (updateKey)
  writeFileSync(join(stage, "dist", "update-key.pem"), `${updateKey.trim()}\n`);
process.stdout.write(`staged the app in ${stage}\n`);
