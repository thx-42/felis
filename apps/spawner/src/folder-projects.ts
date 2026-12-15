import type { ChildProcess } from "node:child_process";
import {
  type FileHandle,
  mkdir,
  open,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";
import type { SpawnerResult } from "@felis/shared";
import { DriverError } from "./docker-runtime.ts";
import { createFolderEditors } from "./folder-editor.ts";
import { type ExecInput, killGroup, runCommand } from "./folder-exec.ts";
import { hostPath } from "./folder-paths.ts";
import type { FolderRoots } from "./folder-roots.ts";
import {
  createStateStore,
  errorCodeOf,
  messageOf,
  type StateStore,
} from "./folder-state.ts";
import type { ProjectStart } from "./project-driver.ts";
import { assertProjectId } from "./project-names.ts";

type ReadInput = { projectId: string; path: string; maxBytes: number };
type WriteInput = { projectId: string; path: string; content: string };

type FolderContext = {
  roots: FolderRoots;
  states: StateStore;
  envs: Map<string, Record<string, string>>;
  running: Map<string, Set<ChildProcess>>;
};

function projectNotFound(projectId: string): DriverError {
  return new DriverError(
    "NOT_FOUND",
    `Project "${projectId}" does not exist: start it before this action.`,
  );
}

const killDelayMs = 2000;

function escalateKill(child: ChildProcess): void {
  const timer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      killGroup(child, "SIGKILL");
    }
  }, killDelayMs);
  timer.unref();
  child.once("close", () => clearTimeout(timer));
}

function killProject(context: FolderContext, projectId: string): void {
  const children = context.running.get(projectId);
  if (!children) return;
  for (const child of children) {
    killGroup(child, "SIGTERM");
    escalateKill(child);
  }
  children.clear();
  context.running.delete(projectId);
}

/** Stops every running command: SIGTERM, then SIGKILL for those that linger. */
async function shutdownProjects(context: FolderContext): Promise<void> {
  const children = new Set<ChildProcess>();
  for (const group of context.running.values()) {
    for (const child of group) children.add(child);
  }
  context.running.clear();
  if (children.size === 0) return;
  for (const child of children) killGroup(child, "SIGTERM");
  const closed = Promise.all(
    [...children].map((child) =>
      child.exitCode !== null || child.signalCode !== null
        ? Promise.resolve()
        : new Promise<void>((resolve) => child.once("close", () => resolve())),
    ),
  );
  let grace: NodeJS.Timeout | undefined;
  await Promise.race([
    closed,
    new Promise<void>((resolve) => {
      grace = setTimeout(resolve, killDelayMs);
      grace.unref();
    }),
  ]);
  if (grace !== undefined) clearTimeout(grace);
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      killGroup(child, "SIGKILL");
    }
  }
}

function chosenFolderGone(folder: string): DriverError {
  return new DriverError(
    "NOT_FOUND",
    `The folder ${folder} chosen for this project no longer exists: open it again from the Mac app.`,
  );
}

/** A chosen folder belongs to the person: it is used as is, never created. */
async function requireChosenFolder(folder: string): Promise<void> {
  try {
    if ((await stat(folder)).isDirectory()) return;
  } catch {
    throw chosenFolderGone(folder);
  }
  throw chosenFolderGone(folder);
}

async function startProject(
  context: FolderContext,
  request: ProjectStart,
): Promise<SpawnerResult<"project.start">> {
  assertProjectId(request.projectId);
  const folder = context.roots.rootOf(request.projectId);
  if (context.roots.chosen(request.projectId)) {
    await requireChosenFolder(folder);
  } else {
    await mkdir(folder, { recursive: true });
  }
  if (request.env !== undefined) {
    context.envs.set(request.projectId, request.env);
  }
  await context.states.change(request.projectId, "running");
  return { state: "running" };
}

async function stopProject(
  context: FolderContext,
  projectId: string,
): Promise<SpawnerResult<"project.stop">> {
  const states = await context.states.read();
  if (states[projectId] === undefined) throw projectNotFound(projectId);
  killProject(context, projectId);
  await context.states.change(projectId, "stopped");
  return { state: "stopped" };
}

async function inspectProject(
  context: FolderContext,
  projectId: string,
): Promise<SpawnerResult<"project.inspect">> {
  const states = await context.states.read();
  const state = states[projectId];
  if (state === undefined) throw projectNotFound(projectId);
  return { state };
}

async function removeProject(
  context: FolderContext,
  projectId: string,
  keepFiles: boolean,
): Promise<SpawnerResult<"project.remove">> {
  assertProjectId(projectId);
  const chosen = context.roots.chosen(projectId);
  killProject(context, projectId);
  await context.states.change(projectId, undefined);
  if (!keepFiles && !chosen) {
    await rm(context.roots.rootOf(projectId), {
      recursive: true,
      force: true,
    });
  }
  return { state: "absent" };
}

async function execInFolder(
  context: FolderContext,
  input: ExecInput,
): Promise<SpawnerResult<"project.exec">> {
  const { env } = await launchOf(context, input.projectId);
  const children =
    context.running.get(input.projectId) ?? new Set<ChildProcess>();
  context.running.set(input.projectId, children);
  return runCommand({
    ...input,
    roots: context.roots,
    env,
    children,
  });
}

/** Where and with what a terminal of a running project starts (D-174). */
export type Launch = { folder: string; env: NodeJS.ProcessEnv };

async function launchOf(
  context: FolderContext,
  projectId: string,
): Promise<Launch> {
  const states = await context.states.read();
  if (states[projectId] !== "running") throw projectNotFound(projectId);
  return {
    folder: context.roots.rootOf(projectId),
    env: { ...process.env, ...(context.envs.get(projectId) ?? {}) },
  };
}

async function openForRead(path: string, given: string): Promise<FileHandle> {
  try {
    return await open(path, "r");
  } catch (error) {
    if (errorCodeOf(error) === "ENOENT") {
      throw new DriverError(
        "NOT_FOUND",
        `Cannot read "${given}": the file does not exist in the project folder.`,
      );
    }
    throw new DriverError(
      "DOCKER_FAILED",
      `Cannot read "${given}": ${messageOf(error)}. Check the folder permissions.`,
    );
  }
}

async function readProjectFile(
  context: FolderContext,
  input: ReadInput,
): Promise<SpawnerResult<"project.file.read">> {
  await launchOf(context, input.projectId);
  const target = hostPath(context.roots, input.projectId, input.path);
  const handle = await openForRead(target, input.path);
  try {
    const buffer = Buffer.alloc(input.maxBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return {
      content: buffer
        .subarray(0, Math.min(bytesRead, input.maxBytes))
        .toString("utf8"),
      truncated: bytesRead > input.maxBytes,
    };
  } finally {
    await handle.close();
  }
}

async function writeProjectFile(
  context: FolderContext,
  input: WriteInput,
): Promise<SpawnerResult<"project.file.write">> {
  await launchOf(context, input.projectId);
  const target = hostPath(context.roots, input.projectId, input.path);
  try {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, input.content, "utf8");
  } catch (error) {
    throw new DriverError(
      "DOCKER_FAILED",
      `Cannot write "${input.path}": ${messageOf(error)}. Check the folder permissions.`,
    );
  }
  return { bytes: Buffer.byteLength(input.content, "utf8") };
}

/** A project as a folder of this computer, with the same shape as the Docker one. */
export function createFolderProjects(base: string, roots: FolderRoots) {
  const context: FolderContext = {
    roots,
    states: createStateStore(base),
    envs: new Map(),
    running: new Map(),
  };
  const editors = createFolderEditors(base);
  return {
    start: (request: ProjectStart) => startProject(context, request),
    stop: (projectId: string) => stopProject(context, projectId),
    inspect: (projectId: string) => inspectProject(context, projectId),
    remove: (projectId: string, keepFiles: boolean) =>
      removeProject(context, projectId, keepFiles),
    startEditor: async (input: { projectId: string }) => {
      const { folder } = await launchOf(context, input.projectId);
      const children =
        context.running.get(input.projectId) ?? new Set<ChildProcess>();
      context.running.set(input.projectId, children);
      return editors.start({ projectId: input.projectId, folder, children });
    },
    launch: (projectId: string) => launchOf(context, projectId),
    exec: (input: ExecInput) => execInFolder(context, input),
    readFile: (input: ReadInput) => readProjectFile(context, input),
    writeFile: (input: WriteInput) => writeProjectFile(context, input),
    shutdown: () => shutdownProjects(context),
  };
}
