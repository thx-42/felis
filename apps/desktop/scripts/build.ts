// Bundles the app for Electron: the main process, the preloads and the pages' scripts.
// Usage: node scripts/build.ts   (then `electron .` from apps/desktop)
import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BuildOptions, build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = (path: string) => join(root, "src", path);
const out = (name: string) => join(root, "dist", name);
const node: BuildOptions = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron", "@jitsi/robotjs"],
  minify: true,
  // The main process finds its pages next to dist/.
  define: { "import.meta.dirname": "__dirname" },
  logLevel: "warning",
};
const page: BuildOptions = {
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "chrome140",
  minify: true,
  logLevel: "warning",
};

await Promise.all([
  build({
    ...node,
    entryPoints: [source("main/main.ts")],
    outfile: out("main.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/launcher.ts")],
    outfile: out("launcher.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/consent.ts")],
    outfile: out("consent.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/banner.ts")],
    outfile: out("banner.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/guide.ts")],
    outfile: out("guide.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/strip.ts")],
    outfile: out("strip.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/panel.ts")],
    outfile: out("panel.cjs"),
  }),
  build({
    ...node,
    entryPoints: [source("preload/instance.ts")],
    outfile: out("instance.cjs"),
  }),
  // Dictation's process; sherpa-onnx is native, loaded from node_modules (D-197).
  build({
    ...node,
    entryPoints: [source("voice/worker.ts")],
    outfile: out("voice-worker.cjs"),
    external: ["electron", "sherpa-onnx-node"],
  }),
  // felis-node, run by the app for the chosen folders (D-196).
  build({
    ...node,
    entryPoints: [join(root, "..", "spawner", "src", "main.ts")],
    outfile: out("felis-node.mjs"),
    format: "esm",
    external: ["cpu-features", "@lydell/node-pty"],
    define: {
      __dirname: "import.meta.dirname",
      __filename: "import.meta.filename",
    },
    banner: {
      js: "import{createRequire}from'module';const require=createRequire(import.meta.url);",
    },
  }),
  build({
    ...page,
    entryPoints: [source("renderer/launcher.ts")],
    outfile: out("launcher-page.js"),
  }),
  build({
    ...page,
    entryPoints: [source("renderer/consent.ts")],
    outfile: out("consent-page.js"),
  }),
  build({
    ...page,
    entryPoints: [source("renderer/banner.ts")],
    outfile: out("banner-page.js"),
  }),
  build({
    ...page,
    entryPoints: [source("renderer/guide.ts")],
    outfile: out("guide-page.js"),
  }),
  build({
    ...page,
    entryPoints: [source("renderer/panel-off.ts")],
    outfile: out("panel-off-page.js"),
  }),
  build({
    ...page,
    entryPoints: [source("renderer/strip.ts")],
    outfile: out("strip-page.js"),
  }),
]);

// The web app's dither masks, for the launcher's side panel and the permission guide.
for (const name of [
  "fade-corner-480.png",
  "fade-radial-480.png",
  "fade-down-160.png",
]) {
  await copyFile(
    join(root, "..", "web", "src", "theme", "dither", name),
    out(name),
  );
}
