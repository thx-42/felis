import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "felis-lsp.mjs");
const path = `${join(here, "node_modules", ".bin")}${delimiter}${process.env.PATH}`;
const slow = { timeout: 60_000 };

let project: string;

const files = {
  "package.json": "{}",
  "src/math.ts": "export function double(n: number) {\n  return n * 2;\n}\n",
  "src/main.ts":
    'import { double } from "./math";\nconst wrong: string = double(2);\n',
  "tool.py": "def double(n):\n    return n * 2\n\nprint(double(2))\n",
  "notes.txt": "rien\n",
};

beforeAll(async () => {
  project = await mkdtemp(join(tmpdir(), "felis-lsp-"));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(project, name)), { recursive: true });
    await writeFile(join(project, name), content);
  }
});

afterAll(async () => {
  await rm(project, { recursive: true, force: true });
});

async function lsp(...args: string[]) {
  const run = promisify(execFile)(process.execPath, [script, ...args], {
    cwd: project,
    env: { ...process.env, PATH: path },
  });
  return (await run).stdout;
}

test.concurrent("reports a TypeScript type error", slow, async () => {
  expect(await lsp("diagnostics", "src/main.ts")).toMatch(
    /src\/main\.ts:2:7 error .*number.*string/,
  );
});

test.concurrent("finds a definition in another file", slow, async () => {
  expect(await lsp("definition", "src/main.ts", "2", "23")).toContain(
    "src/math.ts:1:17  export function double(n: number) {",
  );
});

test.concurrent("lists Python references and symbols", slow, async () => {
  const [references, symbols] = await Promise.all([
    lsp("references", "tool.py", "1", "5"),
    lsp("symbols", "tool.py"),
  ]);
  expect(references).toContain("tool.py:4:7  print(double(2))");
  expect(symbols).toContain("1:5 function double");
});

test.concurrent("refuses a file no language server reads", async () => {
  await expect(lsp("symbols", "notes.txt")).rejects.toMatchObject({
    code: 2,
    stderr: expect.stringContaining("Supported extensions: .ts"),
  });
});
