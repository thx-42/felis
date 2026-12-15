import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gitLogSchema, gitStatusSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { gitServer, initRepository } from "./project-git-testing.ts";

let repo: Awaited<ReturnType<typeof gitServer>>;

beforeEach(async () => {
  repo = await gitServer();
  await repo.sh(initRepository);
  await writeFile(join(repo.dir, "a.ts"), "one\n");
  await writeFile(join(repo.dir, "old.md"), "moved\n");
  await repo.sh("git add -A && git commit -q -m init");
});

afterEach(async () => {
  await repo.cleanup();
});

test("reads modified, untracked and renamed files with their branch", async () => {
  await writeFile(join(repo.dir, "a.ts"), "two\n");
  await writeFile(join(repo.dir, "été 1.txt"), "x");
  await repo.sh("git mv old.md new.md");

  const response = await repo.server.browser.get(`${repo.git}/status`);

  expect(response.status).toBe(200);
  const status = gitStatusSchema.parse(await response.json());
  expect(status).toMatchObject({ branch: "main", upstream: null, ahead: 0 });
  expect(status.files).toEqual(
    expect.arrayContaining([
      { path: "a.ts", index: "unmodified", worktree: "modified" },
      { path: "été 1.txt", index: "untracked", worktree: "untracked" },
      {
        path: "new.md",
        origPath: "old.md",
        index: "renamed",
        worktree: "unmodified",
      },
    ]),
  );
  expect(status.files).toHaveLength(3);
});

test("unstages, refuses an empty commit, and commits shell characters verbatim", async () => {
  const message = `Fix 'quotes' "and" $(rm -rf /) \`touch pwned\`\n\nbody`;
  await writeFile(join(repo.dir, "a.ts"), "two\n");
  await repo.server.browser.post(`${repo.git}/stage`, { paths: ["a.ts"] });
  await repo.server.browser.post(`${repo.git}/unstage`, { paths: ["a.ts"] });

  const empty = await repo.server.browser.post(`${repo.git}/commit`, {
    message: "nothing",
  });
  expect(empty.status).toBe(409);
  expect(await empty.json()).toMatchObject({ code: "GIT_NOTHING_TO_COMMIT" });
  expect(await readFile(join(repo.dir, "a.ts"), "utf8")).toBe("two\n");

  await repo.server.browser.post(`${repo.git}/stage`, { paths: ["a.ts"] });
  const response = await repo.server.browser.post(`${repo.git}/commit`, {
    message,
  });

  expect(response.status).toBe(200);
  const { hash } = (await response.json()) as { hash: string };
  const log = gitLogSchema.parse(
    await (await repo.server.browser.get(`${repo.git}/log`)).json(),
  );
  expect(log.commits[0]).toMatchObject({
    hash,
    subject: `Fix 'quotes' "and" $(rm -rf /) \`touch pwned\``,
  });
  expect((await repo.sh("git log -1 --format=%B")).stdout.trimEnd()).toBe(
    message,
  );
  await expect(access(join(repo.dir, "pwned"))).rejects.toThrow();
});
