import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { dropStaleTypes } from "./type-cache.ts";

const tsc = join(import.meta.dirname, "../node_modules/.bin/tsc");
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(realpathSync(tmpdir()), "felis-types-"));
  mkdirSync(join(root, "src"));
  const write = (path: string, text: string) =>
    writeFileSync(join(root, path), text);
  write("src/texts.json", '{ "title": "Hello", "used": "Yes" }');
  write(
    "src/resources.ts",
    'import texts from "./texts.json" with { type: "json" };\nexport const resources = { fr: { texts } } as const;\n',
  );
  write(
    "src/page.ts",
    'import { resources } from "./resources.ts";\nexport const shown: string = resources.fr.texts.used;\n',
  );
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        module: "preserve",
        target: "esnext",
        strict: true,
        noEmit: true,
        allowImportingTsExtensions: true,
        resolveJsonModule: true,
        types: [],
      },
      include: ["src"],
    }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("a text removed from a catalog but still shown fails with a warm cache", () => {
  const cache = join(root, "types.tsbuildinfo");
  const check = () => {
    dropStaleTypes(cache, join(root, "src"));
    const args = ["-p", root, "--incremental", "--tsBuildInfoFile", cache];
    return spawnSync(tsc, args, { encoding: "utf8" });
  };
  expect(check()).toMatchObject({ status: 0, stdout: "" });
  writeFileSync(join(root, "src/texts.json"), '{ "title": "Hello" }');
  const broken = check();
  expect(broken.status).not.toBe(0);
  expect(broken.stdout).toContain("page.ts");
  writeFileSync(join(root, "src/texts.json"), '{ "used": "Yes" }');
  expect(check()).toMatchObject({ status: 0, stdout: "" });
});
