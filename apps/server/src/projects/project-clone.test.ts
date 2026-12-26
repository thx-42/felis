import type { Project, SpawnerRequest, SpawnerResult } from "@felis/shared";
import { expect, test } from "vitest";
import type { SpawnerLink } from "../computers/link.ts";
import { cloneIfNeeded } from "./project-clone.ts";

type LinkRequest = SpawnerRequest extends infer R
  ? R extends SpawnerRequest
    ? Omit<R, "id">
    : never
  : never;

type Link = Pick<SpawnerLink, "request">;
type Outcome = { exitCode: number; stderr: string };

const gibibyte = 1024 ** 3;

function projectWith(source: Project["source"]): Project {
  return {
    id: "project-1",
    workspaceId: "workspace-1",
    machineId: "local",
    name: "kumo-web",
    source,
    size: "small",
    cpus: 2,
    memoryBytes: 4 * gibibyte,
    diskBytes: 10 * gibibyte,
    idleMinutes: 60,
    lastActiveAt: null,
    localNetwork: false,
    variables: {},
    runCommand: null,
    state: "starting",
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
}

function reply<R extends LinkRequest>(
  outcome: Outcome,
): SpawnerResult<R["type"]> {
  return {
    ...outcome,
    stdout: "",
    truncated: false,
    timedOut: false,
    durationMs: 1,
  } as SpawnerResult<R["type"]>;
}

function testLink(options: { git?: boolean; clone?: Outcome } = {}) {
  const requests: LinkRequest[] = [];
  const link: Link = {
    async request<R extends LinkRequest>(
      request: R,
    ): Promise<SpawnerResult<R["type"]>> {
      requests.push(request);
      const exec = request as Extract<LinkRequest, { type: "project.exec" }>;
      if (exec.command.startsWith("git clone")) {
        return reply<R>(options.clone ?? { exitCode: 0, stderr: "" });
      }
      return reply<R>({ exitCode: options.git ? 0 : 1, stderr: "" });
    },
  };
  return { link, requests };
}

test("makes an empty source a repository, once", async () => {
  const { link, requests } = testLink({ git: true });

  await cloneIfNeeded(link, projectWith({ kind: "empty" }));

  expect(requests).toEqual([
    expect.objectContaining({
      type: "project.exec",
      command: "test -d .git || git init -q -b main",
    }),
  ]);
});

test("a failed git init leaves the project usable", async () => {
  const { link } = testLink();

  await expect(
    cloneIfNeeded(link, projectWith({ kind: "empty" })),
  ).resolves.toBeUndefined();
});

test("checks for .git, then clones a public repository", async () => {
  const { link, requests } = testLink();

  await cloneIfNeeded(
    link,
    projectWith({ kind: "clone", url: "https://github.com/example/repo.git" }),
  );

  expect(requests).toHaveLength(2);
  expect(requests[0]).toMatchObject({
    type: "project.exec",
    projectId: "project-1",
    command: "test -d .git",
  });
  expect(requests[1]).toMatchObject({
    type: "project.exec",
    projectId: "project-1",
    command: "git clone --depth 50 -- 'https://github.com/example/repo.git' .",
    timeoutMs: 600_000,
  });
});

test("escapes a quote in the URL for the shell", async () => {
  const { link, requests } = testLink();

  await cloneIfNeeded(
    link,
    projectWith({
      kind: "clone",
      url: "https://github.com/o'brien/repo.git",
    }),
  );

  expect(requests[1]).toMatchObject({
    command:
      "git clone --depth 50 -- 'https://github.com/o'\\''brien/repo.git' .",
  });
});

test("does not clone again when .git exists", async () => {
  const { link, requests } = testLink({ git: true });

  await cloneIfNeeded(
    link,
    projectWith({ kind: "clone", url: "https://github.com/example/repo.git" }),
  );

  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ command: "test -d .git" });
});

test("refuses a private repository without touching the container", async () => {
  const { link, requests } = testLink();

  await expect(
    cloneIfNeeded(
      link,
      projectWith({
        kind: "clone",
        url: "https://github.com/example/private.git",
        credential: "{{vault:github}}",
      }),
    ),
  ).rejects.toMatchObject({ code: "PROJECT_PRIVATE_CLONE" });
  expect(requests).toEqual([]);
});

test("refuses a URL that is not https", async () => {
  for (const url of [
    "git@github.com:example/repo.git",
    "file:///etc",
    "https://token@github.com/example/repo.git",
  ]) {
    const { link, requests } = testLink();

    await expect(
      cloneIfNeeded(link, projectWith({ kind: "clone", url })),
    ).rejects.toMatchObject({ code: "PROJECT_BAD_URL" });
    expect(requests).toEqual([]);
  }
});

test("reports the end of git's error when the clone fails", async () => {
  const stderr = `${"x".repeat(600)}fatal: repository not found`;
  const { link } = testLink({ clone: { exitCode: 128, stderr } });

  await expect(
    cloneIfNeeded(
      link,
      projectWith({
        kind: "clone",
        url: "https://github.com/example/missing.git",
      }),
    ),
  ).rejects.toMatchObject({
    code: "PROJECT_CLONE_FAILED",
    params: { detail: stderr.slice(-500) },
  });
});
