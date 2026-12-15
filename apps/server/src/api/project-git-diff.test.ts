import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GIT_DIFF_PAGE_LINES, gitDiffLinesSchema } from "@felis/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { gitServer, initRepository } from "./project-git-testing.ts";

let repo: Awaited<ReturnType<typeof gitServer>>;

beforeAll(async () => {
  repo = await gitServer();
  await repo.sh(initRepository);
  await writeFile(join(repo.dir, "a.ts"), "one\ntwo\nthree\n");
  await repo.sh("git add -A && git commit -q -m init");
});

afterAll(async () => {
  await repo.cleanup();
});

async function lines(query: string) {
  const response = await repo.server.browser.get(
    `${repo.git}/diff/lines?${query}`,
  );
  expect(response.status).toBe(200);
  return gitDiffLinesSchema.parse(await response.json());
}

test("numbers each line of a small diff on its own side", async () => {
  await writeFile(join(repo.dir, "a.ts"), "one\n2\tbis\nthree\n");

  const diff = await lines("path=a.ts&staged=0");

  expect(diff).toMatchObject({ start: 0, total: 5, binary: false });
  expect(diff.lines.slice(1)).toEqual([
    { kind: "context", oldLine: 1, newLine: 1, text: "one" },
    { kind: "del", oldLine: 2, newLine: null, text: "two" },
    { kind: "add", oldLine: null, newLine: 2, text: "2\tbis" },
    { kind: "context", oldLine: 3, newLine: 3, text: "three" },
  ]);
  expect(diff.lines[0]?.kind).toBe("hunk");
});

test("sends a huge diff one page at a time, numbering kept", async () => {
  const many = (prefix: string) =>
    Array.from({ length: 2_500 }, (_, index) => `${prefix}${index + 1}`);
  await writeFile(join(repo.dir, "big.txt"), `${many("old ").join("\n")}\n`);
  await repo.sh("git add big.txt && git commit -q -m big");
  await writeFile(join(repo.dir, "big.txt"), `${many("new ").join("\n")}\n`);

  const first = await lines("path=big.txt&staged=0");
  // Line 0 is the hunk header, then 2 500 deletions.
  const second = await lines(`path=big.txt&staged=0&start=2501`);

  expect(first.total).toBe(5_001);
  expect(first.lines).toHaveLength(GIT_DIFF_PAGE_LINES);
  expect(second.lines[0]).toEqual({
    kind: "add",
    oldLine: null,
    newLine: 1,
    text: "new 1",
  });
});

test("shows an untracked file whole, and a staged change apart", async () => {
  await writeFile(join(repo.dir, "fresh.md"), "hello\n");
  await writeFile(join(repo.dir, "a.ts"), "uno\ntwo\nthree\n");
  await repo.sh("git add a.ts");

  const fresh = await lines("path=fresh.md&staged=0");
  const staged = await lines("path=a.ts&staged=1");
  const unstaged = await lines("path=a.ts&staged=0");

  expect(fresh.lines.at(-1)).toEqual({
    kind: "add",
    oldLine: null,
    newLine: 1,
    text: "hello",
  });
  expect(staged.lines.map((line) => line.text)).toContain("uno");
  expect(unstaged).toMatchObject({ total: 0, lines: [] });
});

test("stops a page of very long lines early, each cut short", async () => {
  const long = Array.from({ length: 200 }, () => "x".repeat(5_000));
  await writeFile(join(repo.dir, "wide.txt"), `${long.join("\n")}\n`);

  const page = await lines("path=wide.txt&staged=0");

  expect(page.total).toBe(201);
  expect(page.lines.length).toBeLessThan(40);
  expect(page.lines.at(-1)?.text).toHaveLength(2_000);
});
