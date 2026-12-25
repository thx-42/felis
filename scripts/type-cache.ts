import { createHash } from "node:crypto";
import {
  existsSync,
  globSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

/**
 * Forgets the type cache of a project whose JSON files changed. `tsc` does not
 * check again the files that use a JSON import when only the JSON changed: a
 * text removed from a catalog but still shown would pass.
 */
export function dropStaleTypes(cache: string, sources: string): void {
  const hash = createHash("sha256");
  for (const path of globSync("**/*.json", { cwd: sources }).sort()) {
    hash.update(`${path}\0`).update(readFileSync(join(sources, path)));
  }
  const current = hash.digest("hex");
  const mark = `${cache}.json-hash`;
  if (existsSync(mark) && readFileSync(mark, "utf8") === current) return;
  rmSync(cache, { force: true });
  writeFileSync(mark, current);
}
