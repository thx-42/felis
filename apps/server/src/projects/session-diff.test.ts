import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProjectSession, SpawnerRequest } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { runGitOrFail } from "./project-git-exec.ts";
import { gitStage } from "./project-git-write.ts";
import { sessionPath, worktreeScript } from "./project-sessions.ts";
import { takeCheckpoint } from "./session-checkpoint.ts";
import {
  compareUrl,
  sessionDiffFiles,
  sessionDiffLines,
  sessionPullRequestUrl,
} from "./session-diff.ts";
import { sessionLink } from "./session-link.ts";

let root: string | undefined;
const local = (text: string) => text.replaceAll("/workspace", root ?? "");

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

const base = {
  connected: () => true,
  async request(request: SpawnerRequest) {
    if (request.type !== "project.exec") throw new Error(request.type);
    const outcome = run(
      local(request.command),
      local(request.cwd ?? "/workspace"),
    );
    return { ...outcome, truncated: false, timedOut: false };
  },
} as unknown as SpawnerLink;

const session: ProjectSession = {
  id: "s1",
  projectId: "p",
  threadId: "t",
  agentMemberId: "a",
  title: "Créneaux",
  branch: "session/creneaux-s1",
  baseBranch: "main",
  path: sessionPath("s1"),
  state: "active",
  responder: { kind: "agent" },
  mode: "edits",
  activity: "idle",
  cardId: null,
  createdAt: new Date().toISOString(),
};
const link = sessionLink(base, session.path);
const sh = (command: string) => runGitOrFail(link, "p", command);
const paths = async (
  scope: "turn" | "uncommitted" | "commits" | "branch",
  n?: number,
) =>
  (await sessionDiffFiles(link, session, { scope, n }))
    .map((file) => file.path)
    .sort();

async function setUpRepo(): Promise<void> {
  root = await mkdtemp(join(tmpdir(), "felis-diff-"));
  run(
    "git init -q -b main && echo one > a.txt && git add . && git commit -qm one",
    root,
  );
  await runGitOrFail(
    base,
    "p",
    worktreeScript({
      branch: session.branch ?? "",
      path: session.path,
      base: "main",
    }),
  );
}

afterEach(async () => {
  if (!root) return;
  const gone = root;
  root = undefined;
  await rm(gone, { recursive: true, force: true });
});

test("four scopes look at the last turn, what is not committed, the commits, and the whole branch", async () => {
  await setUpRepo();
  await sh("echo two > b.txt && git add b.txt && git commit -qm two");
  await sh("echo changed > a.txt");
  await takeCheckpoint(link, session, "run-1");
  await sh("echo new > c.txt");
  await takeCheckpoint(link, session, "run-2");

  expect(await paths("uncommitted")).toEqual(["a.txt", "c.txt"]);
  expect(await paths("commits")).toEqual(["b.txt"]);
  expect(await paths("branch")).toEqual(["a.txt", "b.txt", "c.txt"]);
  // The first turn counts from the branch's start; the next from the turn before.
  expect(await paths("turn", 1)).toEqual(["a.txt", "b.txt"]);
  expect(await paths("turn", 2)).toEqual(["c.txt"]);
  expect(
    await sessionDiffFiles(link, session, { scope: "turn", n: 2 }),
  ).toEqual([{ path: "c.txt", added: 1, removed: 0 }]);
});

test("a renamed file is a deletion and an addition, with lines to show", async () => {
  await setUpRepo();
  await sh("git mv a.txt b.txt && git commit -qm rename");

  const files = await sessionDiffFiles(link, session, { scope: "commits" });
  expect([...files].sort((x, y) => x.path.localeCompare(y.path))).toEqual([
    { path: "a.txt", added: 0, removed: 1 },
    { path: "b.txt", added: 1, removed: 0 },
  ]);
  const diff = await sessionDiffLines(link, session, {
    scope: "commits",
    path: "b.txt",
    start: 0,
  });
  expect(diff.lines.filter((line) => line.kind === "add")).toEqual([
    { kind: "add", oldLine: null, newLine: 1, text: "one" },
  ]);
});

test("a folder named with brackets is a path, not a pattern", async () => {
  await setUpRepo();
  await sh(
    [
      "mkdir -p 'app/[id]' app/i app/d",
      "printf 'one\\n' > 'app/[id]/page.tsx'",
      "printf 'one\\n' > app/i/page.tsx",
      "printf 'one\\n' > app/d/page.tsx",
      "git add -A && git commit -qm pages",
      "printf 'next\\n' > 'app/[id]/page.tsx'",
      "printf 'inner\\n' > app/i/page.tsx",
      "printf 'dear\\n' > app/d/page.tsx",
      "git commit -qam pages-again",
    ].join("\n"),
  );

  const diff = await sessionDiffLines(link, session, {
    scope: "commits",
    path: "app/[id]/page.tsx",
    start: 0,
  });
  expect(diff.lines.filter((line) => line.kind === "add")).toEqual([
    { kind: "add", oldLine: null, newLine: 1, text: "next" },
  ]);

  // Staging the same path stages that file only.
  await sh("printf 'third\\n' > 'app/[id]/page.tsx'");
  await gitStage(link, "p", ["app/[id]/page.tsx"]);
  expect((await sh("git diff --cached --name-only")).stdout).toBe(
    "app/[id]/page.tsx\n",
  );
});

test("a file's lines come back numbered for the scope asked", async () => {
  await setUpRepo();
  await sh("printf 'one\\nmore\\n' > a.txt");
  const diff = await sessionDiffLines(link, session, {
    scope: "uncommitted",
    path: "a.txt",
    start: 0,
  });
  expect(diff.lines.filter((line) => line.kind === "add")).toEqual([
    { kind: "add", oldLine: null, newLine: 2, text: "more" },
  ]);
  expect(diff.binary).toBe(false);
});

test("the pull request opens on GitHub for a GitHub origin, nowhere else", async () => {
  await setUpRepo();
  expect(await sessionPullRequestUrl(link, session)).toBeNull();
  await sh("git remote add origin git@github.com:teo/kumo-web.git");
  expect(await sessionPullRequestUrl(link, session)).toBe(
    "https://github.com/teo/kumo-web/compare/main...session/creneaux-s1?expand=1",
  );
});

test("remotes are named whatever their form, and unknown hosts give no link", () => {
  const want = "https://github.com/o/r/compare/main...b?expand=1";
  expect(compareUrl("https://github.com/o/r.git", "main", "b")).toBe(want);
  expect(compareUrl("https://tok@github.com/o/r", "main", "b")).toBe(want);
  expect(compareUrl("ssh://git@github.com/o/r.git", "main", "b")).toBe(want);
  expect(compareUrl("git@gitlab.com:o/r.git", "main", "b")).toBeNull();
  expect(compareUrl("", "main", "b")).toBeNull();
});
