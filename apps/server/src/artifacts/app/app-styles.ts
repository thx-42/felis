import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { posix } from "node:path";
import { compile } from "tailwindcss";

const require = createRequire(import.meta.url);
const tailwindSheet = /^tailwindcss(\/(preflight|theme|utilities)(\.css)?)?$/;

async function sheetOf(
  id: string,
  base: string,
  files: ReadonlyMap<string, string>,
) {
  if (tailwindSheet.test(id)) {
    const name = id === "tailwindcss" ? "index" : id.split("/")[1];
    const path = require.resolve(
      `tailwindcss/${(name ?? "index").replace(/\.css$/, "")}.css`,
    );
    return { path, base, content: await readFile(path, "utf8") };
  }
  const path = posix.normalize(posix.join(base, id));
  const content = files.get(path);
  if (content === undefined)
    throw new Error(`"${id}" is not a file of the app`);
  return { path, base: posix.dirname(path), content };
}

/** Everything that may be a class name; Tailwind drops what is not. */
function candidates(files: ReadonlyMap<string, string>): string[] {
  const found = new Set<string>();
  for (const [path, content] of files) {
    if (!/\.(tsx?|jsx?|html)$/.test(path)) continue;
    for (const word of content.match(/[^\s"'`<>{}]+/g) ?? []) found.add(word);
  }
  return [...found];
}

/** A stylesheet with Tailwind's classes written out, when it asks for them. */
export async function compileStyle(
  path: string,
  content: string,
  files: ReadonlyMap<string, string>,
): Promise<string> {
  if (!/tailwindcss/.test(content)) return content;
  const sheet = await compile(content, {
    base: posix.dirname(path),
    loadStylesheet: (id, base) => sheetOf(id, base, files),
    loadModule: () =>
      Promise.reject(
        new Error("Tailwind plugins and configs are not available"),
      ),
  });
  return sheet.build(candidates(files));
}
