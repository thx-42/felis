import { gitAccessListSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { project } from "../db/schema.ts";
import { instanceAdminId } from "../machines/admin.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { gitServer, initRepository } from "./project-git-testing.ts";

const token = "ghp_route-secret";

let repo: Awaited<ReturnType<typeof gitServer>>;

beforeEach(async () => {
  repo = await gitServer({ access: true });
  await repo.sh(`${initRepository} && git commit -q --allow-empty -m init`);
});

afterEach(async () => {
  await repo.cleanup();
});

/** The project as if cloned with the vault key `github`. */
function withKey(): void {
  const { server } = repo;
  personWithItem(
    { db: server.db, crypto: server.vault },
    {
      workspaceId: repo.project.workspaceId,
      userId: instanceAdminId(server.db) ?? "",
      name: "github",
      fields: { kind: "secret", genre: "token", value: token },
    },
  );
  server.db
    .update(project)
    .set({
      source: {
        kind: "clone",
        url: "https://github.com/teo/kumo-web.git",
        credential: "{{vault:github}}",
      },
    })
    .where(eq(project.id, repo.project.id))
    .run();
}

test("lists an ask with its key name, then allows it once", async () => {
  withKey();
  repo.access?.ask("local", {
    type: "git.credential.ask",
    askId: "ask-1",
    projectId: repo.project.id,
    protocol: "https",
    host: "github.com",
    path: "teo/kumo-web.git",
    command: "git push",
  });

  const listed = await repo.server.browser.get(`${repo.git}/access`);

  expect(listed.status).toBe(200);
  const text = await listed.text();
  expect(text).not.toContain(token);
  expect(gitAccessListSchema.parse(JSON.parse(text)).asks).toMatchObject([
    {
      askId: "ask-1",
      host: "github.com",
      command: "git push",
      keyName: "github",
    },
  ]);
  const allowed = await repo.server.browser.post(`${repo.git}/access/ask-1`, {
    allow: true,
  });
  expect(allowed.status).toBe(204);
  expect(repo.answers).toMatchObject([
    { askId: "ask-1", credential: { password: token } },
  ]);
  const again = await repo.server.browser.post(`${repo.git}/access/ask-1`, {
    allow: true,
  });
  expect(again.status).toBe(404);
  expect(await again.json()).toMatchObject({ code: "GIT_ASK_GONE" });
});

test("fetching a repository without a remote says so", async () => {
  const response = await repo.server.browser.post(`${repo.git}/fetch`, {});

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "GIT_FAILED" });
});

test("a failed Git command clears the pre-approval bound to its remote", async () => {
  withKey();
  const failed = await repo.server.browser.post(`${repo.git}/push`, {});
  expect(failed.status).toBe(409);

  repo.access?.ask("local", {
    type: "git.credential.ask",
    askId: "after-failure",
    projectId: repo.project.id,
    protocol: "https",
    host: "github.com",
    path: "teo/kumo-web.git",
    command: "git push",
  });
  expect(repo.answers).toEqual([]);
  expect(repo.access?.pending(repo.project.id)).toHaveLength(1);
});

test("pushes a new branch to its remote with an upstream", async () => {
  await repo.sh(
    "git init -q --bare remote.git && git remote add origin ./remote.git",
  );

  const response = await repo.server.browser.post(`${repo.git}/push`, {});

  expect(response.status).toBe(200);
  const upstream = await repo.sh("git rev-parse --abbrev-ref '@{u}'");
  expect(upstream.stdout.trim()).toBe("origin/main");
});
