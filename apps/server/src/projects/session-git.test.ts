import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProjectSession, SpawnerRequest } from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { runGitOrFail } from "./project-git-exec.ts";
import { sessionPath, worktreeScript } from "./project-sessions.ts";
import { sessionLink } from "./session-link.ts";
import { mergeSession, reviewSession } from "./session-merge.ts";

let root: string;

/** The container's /workspace is a temporary folder: real bash, real Git. */
const local = (text: string) => text.replaceAll("/workspace", root);

function run(command: string, cwd: string) {
  const done = spawnSync("bash", ["-c", command], {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  });
  return {
    exitCode: done.status ?? 1,
    stdout: done.stdout,
    stderr: done.stderr,
  };
}

const link = {
  connected: () => true,
  async request(request: SpawnerRequest) {
    if (request.type === "project.exec") {
      const outcome = run(
        local(request.command),
        local(request.cwd ?? "/workspace"),
      );
      return { ...outcome, truncated: false, timedOut: false };
    }
    if (request.type === "project.file.read") {
      return {
        content: await readFile(local(request.path), "utf8"),
        truncated: false,
      };
    }
    throw new Error(`Not expected here: ${request.type}`);
  },
} as unknown as SpawnerLink;

function session(id: string, branch: string): ProjectSession {
  return {
    id,
    projectId: "p",
    threadId: "t",
    agentMemberId: "a",
    title: "Créneaux",
    branch,
    baseBranch: "main",
    path: sessionPath(id),
    state: "active",
    responder: { kind: "agent" },
    mode: "edits",
    activity: "idle",
    cardId: null,
    createdAt: new Date().toISOString(),
  };
}

async function sh(command: string, at = "/workspace") {
  return runGitOrFail(sessionLink(link, at), "p", command);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "felis-session-"));
  run(
    "git init -q -b main && echo 'hello' > a.txt && git add . && git commit -qm one",
    root,
  );
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test("a session works in its own worktree, and merges into its base", async () => {
  const first = session("s1", "session/creneaux-s1");
  await sh(
    worktreeScript({
      branch: "session/creneaux-s1",
      path: first.path,
      base: "main",
    }),
  );
  // Its commands start in its folder: the repository stays untouched.
  await sh(
    "echo 'slots' > b.txt && git add b.txt && git commit -qm slots",
    first.path,
  );
  expect(run("ls", root).stdout).not.toContain("b.txt");
  expect(run("git status --porcelain", root).stdout).toBe("");

  const review = await reviewSession(link, first);
  expect(review).toEqual({
    files: [{ path: "b.txt", added: 1, removed: 0 }],
    uncommitted: [],
    commits: 1,
    conflicts: [],
  });
  await mergeSession(link, first, true);
  expect(run("cat b.txt", root).stdout).toBe("slots\n");
  expect(run("git branch --list 'session/*'", root).stdout).toBe("");
  expect(run("git worktree list", root).stdout.split("\n")[1]).toBe("");
});

test("a conflict is found before merging, and leaves the repository as it was", async () => {
  const second = session("s2", "session/pied-s2");
  await sh(
    worktreeScript({
      branch: "session/pied-s2",
      path: second.path,
      base: "main",
    }),
  );
  await sh("echo 'theirs' > a.txt && git commit -qam theirs", second.path);
  run("echo 'ours' > a.txt && git commit -qam ours", root);

  expect((await reviewSession(link, second)).conflicts).toEqual(["a.txt"]);
  await expect(mergeSession(link, second, true)).rejects.toMatchObject({
    code: "SESSION_CONFLICT",
  });
  expect(run("cat a.txt", root).stdout).toBe("ours\n");
  expect(run("git status --porcelain", root).stdout).toBe("");
});

async function opened(id: string, branch: string) {
  const one = session(id, branch);
  await sh(worktreeScript({ branch, path: one.path, base: "main" }));
  return one;
}

test("a renamed file reads as its source and destination, spaces and accents kept", async () => {
  const one = await opened("s3", "session/nom-s3");
  await sh("git mv a.txt 'été 2026.txt' && git commit -qm rename", one.path);
  expect((await reviewSession(link, one)).files).toEqual([
    { path: "été 2026.txt", from: "a.txt", added: 0, removed: 0 },
  ]);
});

test("a folder moved off its branch, or holding ignored files of its own, is kept", async () => {
  const one = await opened("s4", "session/tete-s4");
  await sh(
    "git checkout -q --detach && echo x > c.txt && git add c.txt && git commit -qm off",
    one.path,
  );
  await expect(mergeSession(link, one, true)).rejects.toMatchObject({
    code: "SESSION_HEAD_MOVED",
  });
  await sh("git checkout -q session/tete-s4", one.path);
  await sh(
    "printf 'local-data\\nnode_modules\\n' > .gitignore && git add .gitignore && git commit -qm ignore && mkdir -p local-data node_modules/x && echo keep > local-data/notes && echo gen > node_modules/x/i.js",
    one.path,
  );
  await expect(mergeSession(link, one, true)).rejects.toMatchObject({
    code: "SESSION_LOCAL_DATA",
    params: { files: "local-data/notes" },
  });
  expect(run(`cat ${local(one.path)}/local-data/notes`, root).stdout).toBe(
    "keep\n",
  );
  expect(run("git log --oneline", root).stdout).not.toContain("ignore");
});
