import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gitBranchesSchema, gitLogSchema } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { gitServer, initRepository } from "./project-git-testing.ts";

let repo: Awaited<ReturnType<typeof gitServer>>;

beforeEach(async () => {
  repo = await gitServer();
});

afterEach(async () => {
  await repo.cleanup();
});

async function twoBranches() {
  await repo.sh(initRepository);
  await writeFile(join(repo.dir, "a.ts"), "one\n");
  await repo.sh("git add -A && git commit -q -m first");
  await repo.sh("git switch -q -c feature");
  await writeFile(join(repo.dir, "a.ts"), "two\n");
  await repo.sh("git commit -q -am second && git switch -q main");
  const hashes = await repo.sh("git rev-parse main feature");
  return hashes.stdout.trim().split("\n");
}

test("reads history, validates and switches branches, and lists them", async () => {
  const [first, second] = await twoBranches();

  const log = gitLogSchema.parse(
    await (await repo.server.browser.get(`${repo.git}/log?limit=10`)).json(),
  );
  expect(log.truncated).toBe(false);
  expect(log.commits).toMatchObject([
    { hash: second, parents: [first], subject: "second", refs: ["feature"] },
    {
      hash: first,
      parents: [],
      subject: "first",
      author: "Teo Test",
      email: "teo@example.com",
      refs: ["HEAD", "main"],
    },
  ]);

  for (const branch of ["-x", "a..b"]) {
    const response = await repo.server.browser.post(`${repo.git}/checkout`, {
      branch,
      create: true,
    });
    expect(response.status).toBe(400);
  }

  const created = await repo.server.browser.post(`${repo.git}/checkout`, {
    branch: "fix/login",
    create: true,
  });
  const unknown = await repo.server.browser.post(`${repo.git}/checkout`, {
    branch: "nowhere",
  });

  expect(created.status).toBe(200);
  expect(unknown.status).toBe(409);
  expect(await unknown.json()).toMatchObject({ code: "GIT_FAILED" });
  const branches = gitBranchesSchema.parse(
    await (await repo.server.browser.get(`${repo.git}/branches`)).json(),
  );
  expect(branches.current).toBe("fix/login");
  expect(branches.branches.map((branch) => branch.name)).toEqual([
    "feature",
    "fix/login",
    "main",
  ]);
});

test("says the folder is not a repository", async () => {
  // A started project is one (D-169): its .git was removed by hand here.
  await repo.sh("rm -rf .git");
  for (const path of ["status", "log", "branches"]) {
    const response = await repo.server.browser.get(`${repo.git}/${path}`);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "GIT_NO_REPOSITORY" });
  }
});
