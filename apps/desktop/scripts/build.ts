// Bundles the app for Electron: the main process, the preloads and the pages' scripts.
// Usage: node scripts/build.ts   (then `electron .` from apps/desktop)
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BuildOptions, build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = (path: string) => join(root, "src", path);
const outDir = join(root, "dist");
const out = (name: string) => join(outDir, name);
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

await mkdir(outDir, { recursive: true });
await Promise.all([
  build({
    ...node,
    entryPoints: {
      main: source("main/main.ts"),
      launcher: source("preload/launcher.ts"),
      consent: source("preload/consent.ts"),
      banner: source("preload/banner.ts"),
      guide: source("preload/guide.ts"),
      strip: source("preload/strip.ts"),
      panel: source("preload/panel.ts"),
      instance: source("preload/instance.ts"),
    },
    outdir: outDir,
    outExtension: { ".js": ".cjs" },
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
    entryPoints: {
      "launcher-page": source("renderer/launcher.ts"),
      "consent-page": source("renderer/consent.ts"),
      "banner-page": source("renderer/banner.ts"),
      "guide-page": source("renderer/guide.ts"),
      "panel-off-page": source("renderer/panel-off.ts"),
      "strip-page": source("renderer/strip.ts"),
    },
    outdir: outDir,
  }),
  copyFile(join(root, "..", "web", "public", "icon-512.png"), out("felis.png")),
  // The web app's type, for the app's own windows (renderer/skin.css).
  ...(["geist", "geist-mono"] as const).map((name) =>
    copyFile(
      fileURLToPath(
        import.meta.resolve(
          `@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`,
        ),
      ),
      out(`${name}-latin.woff2`),
    ),
  ),
  // The web app's dither masks, for the launcher's side panel and the permission guide.
  ...["fade-down-160.png"].map((name) =>
    copyFile(
      join(root, "..", "web", "src", "theme", "dither", name),
      out(name),
    ),
  ),
]);
