// Builds the landscape into the phone app, as one page inside a module: its web
// view has no server, and its repository cannot import from this one.
// Usage: node scripts/phone-scene.ts   (then commit it in apps/mobile)
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const result = await build({
  bundle: true,
  platform: "browser",
  format: "iife",
  // The oldest web views the app runs on.
  target: ["safari16", "chrome111"],
  minify: true,
  write: false,
  alias: { "@felis/shared": here("../src/scene/phone-traits.ts") },
  entryPoints: [here("../src/scene/phone-page.ts")],
});
const script = result.outputFiles[0]?.text.trim().replaceAll("</", "<\\/");
if (script === undefined) throw new Error("esbuild gave no script");
const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><meta name="color-scheme" content="light dark"><style>html,body{margin:0;height:100%;overflow:hidden;background:light-dark(#f6f6f7,#0b0b0d)}canvas{display:block;width:100%;height:100%;image-rendering:pixelated}</style></head><body><canvas></canvas><script>${script}</script></body></html>`;
await writeFile(
  here("../../mobile/src/scene/page.json"),
  `${JSON.stringify({ html: page }, null, 2)}\n`,
);
