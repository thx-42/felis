import {
  access,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { MAX_OUTPUT_BYTES } from "./docker-runtime.ts";
import { createFolderProjects } from "./folder-projects.ts";
import { folderRoots } from "./folder-roots.ts";
import type { ProjectStart } from "./project-driver.ts";
import { cancelCommand } from "./running-commands.ts";

const projectId = "test-project";

let base: string;
let chosenFile: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "felis-folder-projects-"));
  chosenFile = join(base, "folders.json");
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function folderProjects() {
  return createFolderProjects(base, folderRoots(base));
}

function chosenProjects() {
  return createFolderProjects(base, folderRoots(base, chosenFile));
}

async function chooseFolder(folder: string): Promise<void> {
  await writeFile(
    chosenFile,
    JSON.stringify({ folders: { [projectId]: folder } }),
    "utf8",
  );
}

function startRequest(overrides: Partial<ProjectStart> = {}): ProjectStart {
  return {
    projectId,
    image: "ignored",
    cpus: 1,
    memoryBytes: 512 * 1024 * 1024,
    pids: 128,
    gvisor: false,
    localNetwork: false,
    ...overrides,
  };
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe("folder project state", () => {
  test("starts a project and another driver reads its state", async () => {
    const driver = folderProjects();
    expect(await driver.start(startRequest())).toEqual({ state: "running" });
    expect(await exists(join(base, "projects", projectId))).toBe(true);
    expect(await driver.inspect(projectId)).toEqual({ state: "running" });

    const second = folderProjects();
    expect(await second.inspect(projectId)).toEqual({ state: "running" });
  });

  test("refuses an unknown project", async () => {
    await expect(folderProjects().inspect("unknown")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("folder project commands", () => {
  test("runs a command from the project folder and from a subfolder", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    const folder = await realpath(join(base, "projects", projectId));

    const here = await driver.exec({
      projectId,
      command: "pwd",
      timeoutMs: 5000,
    });
    expect(here.stdout.trim()).toBe(folder);

    const sub = join(folder, "sub");
    await mkdir(sub);
    const there = await driver.exec({
      projectId,
      command: "pwd",
      cwd: "/workspace/sub",
      timeoutMs: 5000,
    });
    expect(there.stdout.trim()).toBe(sub);
  });

  test("gives the commands the variables of project.start", async () => {
    const driver = folderProjects();
    await driver.start(startRequest({ env: { FOO: "bar" } }));
    const result = await driver.exec({
      projectId,
      command: 'echo "$FOO"',
      timeoutMs: 5000,
    });
    expect(result.stdout.trim()).toBe("bar");
  });

  test("stops a command at its timeout", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    const startedAt = performance.now();
    const result = await driver.exec({
      projectId,
      command: "sleep 30",
      timeoutMs: 1000,
    });
    expect(result.timedOut).toBe(true);
    expect(performance.now() - startedAt).toBeLessThan(5000);
  });

  test("bounds a huge output", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    const result = await driver.exec({
      projectId,
      command: "yes a | head -c 200000",
      timeoutMs: 10_000,
    });
    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.stdout, "utf8")).toBe(MAX_OUTPUT_BYTES);
  });
});

describe("folder project files", () => {
  test("writes and reads files, cutting at maxBytes", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    expect(
      await driver.writeFile({
        projectId,
        path: "src/hello.txt",
        content: "hello",
      }),
    ).toEqual({ bytes: 5 });
    expect(
      await driver.readFile({
        projectId,
        path: "src/hello.txt",
        maxBytes: 100,
      }),
    ).toEqual({ content: "hello", truncated: false });
    expect(
      await driver.readFile({
        projectId,
        path: "src/hello.txt",
        maxBytes: 2,
      }),
    ).toEqual({ content: "he", truncated: true });
  });

  test("refuses to read a missing file", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    await expect(
      driver.readFile({ projectId, path: "missing.txt", maxBytes: 10 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("folder project lifecycle", () => {
  test("refuses exec on a stopped project", async () => {
    const driver = folderProjects();
    await driver.start(startRequest());
    expect(await driver.stop(projectId)).toEqual({ state: "stopped" });
    expect((await driver.inspect(projectId)).state).toBe("stopped");
    await expect(
      driver.exec({ projectId, command: "true", timeoutMs: 5000 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      driver.writeFile({ projectId, path: "a.txt", content: "x" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      driver.readFile({ projectId, path: "a.txt", maxBytes: 10 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("removes the folder unless keepFiles", async () => {
    const driver = folderProjects();
    const folder = join(base, "projects", projectId);
    await driver.start(startRequest());

    expect(await driver.remove(projectId, true)).toEqual({ state: "absent" });
    expect(await exists(folder)).toBe(true);

    expect(await driver.remove(projectId, false)).toEqual({ state: "absent" });
    expect(await exists(folder)).toBe(false);
    await expect(driver.inspect(projectId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("folder project chosen folders", () => {
  test("uses a chosen folder as is and never removes it", async () => {
    const folder = join(base, "my-code");
    await mkdir(folder);
    await writeFile(join(folder, "x"), "hello", "utf8");
    await chooseFolder(folder);
    const driver = chosenProjects();

    expect(await driver.start(startRequest())).toEqual({ state: "running" });
    expect(
      await driver.readFile({ projectId, path: "/workspace/x", maxBytes: 100 }),
    ).toEqual({ content: "hello", truncated: false });

    expect(await driver.remove(projectId, false)).toEqual({ state: "absent" });
    expect(await exists(join(folder, "x"))).toBe(true);
  });

  test("refuses a chosen folder that is gone and creates nothing", async () => {
    const folder = join(base, "gone");
    await chooseFolder(folder);
    const driver = chosenProjects();

    await expect(driver.start(startRequest())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await exists(folder)).toBe(false);
    expect(await exists(join(base, "projects", projectId))).toBe(false);

    await writeFile(folder, "", "utf8");
    await expect(driver.start(startRequest())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

test("shutdown stops running commands", async () => {
  const projects = folderProjects();
  await projects.start(startRequest());
  const running = projects.exec({
    projectId,
    command: "sleep 30",
    timeoutMs: 60_000,
  });
  await new Promise((resolve) => setTimeout(resolve, 100));

  const started = Date.now();
  await projects.shutdown();
  const result = await running;

  expect(result.exitCode).not.toBe(0);
  expect(Date.now() - started).toBeLessThan(5_000);
}, 15_000);

test("a cancelled command is killed, with all it started", async () => {
  const projects = folderProjects();
  await projects.start(startRequest());
  const started = Date.now();
  const running = projects.exec({
    id: "run-1",
    projectId,
    command: "sh -c 'sleep 30; touch late.txt' & wait",
    timeoutMs: 60_000,
  });
  setTimeout(() => cancelCommand("run-1"), 500);

  const result = await running;

  expect(result.exitCode).not.toBe(0);
  expect(Date.now() - started).toBeLessThan(10_000);
}, 20_000);
