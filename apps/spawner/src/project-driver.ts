import type { SpawnerRequest, SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import type {
  Container,
  ContainerCreateOptions,
  ContainerInspectInfo,
} from "dockerode";
import {
  DriverError,
  ensureVolume,
  failed,
  removeVolume,
  stateFromInspect,
  statusCodeOf,
} from "./docker-runtime.ts";
import type { LanGuard } from "./lan-guard.ts";
import { removeIfOutdated } from "./outdated.ts";
import { startEditor } from "./project-editor.ts";
import { envChanged, envConfig } from "./project-env.ts";
import {
  execInProject,
  readProjectFile,
  writeProjectFile,
} from "./project-files.ts";
import {
  assertProjectId,
  projectContainerName,
  projectHomeVolume,
  projectLabels,
  projectNetwork,
  projectWorkspaceVolume,
} from "./project-names.ts";
import { ensureProjectNetwork, removeNetwork } from "./project-network.ts";

/** The resources a project asks for, without the protocol envelope. */
export type ProjectStart = Omit<
  Extract<SpawnerRequest, { type: "project.start" }>,
  "id" | "type"
>;

/** The container of a project: only our HostConfig, never the repository's (D-137). */
export function projectContainerConfig(
  projectId: string,
  request: ProjectStart,
): ContainerCreateOptions {
  assertProjectId(projectId);
  const { Env, labels } = envConfig(request.env);
  return {
    name: projectContainerName(projectId),
    Image: request.image,
    User: "dev",
    WorkingDir: "/workspace",
    ...(Env && { Env }),
    Labels: { ...projectLabels(projectId), ...labels },
    HostConfig: {
      Binds: [
        `${projectWorkspaceVolume(projectId)}:/workspace`,
        `${projectHomeVolume(projectId)}:/home/dev`,
      ],
      NetworkMode: projectNetwork(projectId),
      ...sizeOf(request),
      SecurityOpt: ["no-new-privileges"],
      CapDrop: ["ALL"],
      ...(request.gvisor ? { Runtime: "runsc" } : {}),
      RestartPolicy: { Name: "no" },
    },
  };
}

async function removeContainer(container: Container): Promise<void> {
  try {
    await container.remove({ force: true });
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("removing the project container", error);
    }
  }
}

function sizeOf(request: ProjectStart) {
  return {
    Memory: request.memoryBytes,
    NanoCpus: Math.round(request.cpus * 1e9),
    PidsLimit: request.pids,
  };
}

/** The project's size may have changed since its container was made. */
async function resize(
  container: Container,
  info: ContainerInspectInfo,
  request: ProjectStart,
): Promise<void> {
  const size = sizeOf(request);
  const { Memory, NanoCpus, PidsLimit } = info.HostConfig;
  if (
    Memory === size.Memory &&
    NanoCpus === size.NanoCpus &&
    PidsLimit === size.PidsLimit
  )
    return;
  try {
    // Docker gives swap as much again when none is asked: it must follow.
    await container.update({ ...size, MemorySwap: size.Memory * 2 });
  } catch (error) {
    throw failed("changing the project's size", error);
  }
}

async function ensureProjectContainer(
  docker: Docker,
  request: ProjectStart,
): Promise<Container> {
  const name = projectContainerName(request.projectId);
  const container = docker.getContainer(name);
  try {
    const info = await container.inspect();
    const gone = await removeIfOutdated(docker, container, info, {
      image: request.image,
    });
    if (!gone && !envChanged(info, request.env)) {
      await resize(container, info, request);
      return container;
    }
    // Other variables: made again with them, its volumes kept.
    if (!gone) await removeContainer(container);
  } catch (error) {
    if (error instanceof DriverError) throw error;
    if (statusCodeOf(error) !== 404) {
      throw failed("inspecting the project container", error);
    }
  }
  try {
    return await docker.createContainer(
      projectContainerConfig(request.projectId, request),
    );
  } catch (error) {
    if (statusCodeOf(error) === 409) return docker.getContainer(name);
    throw failed("creating the project container", error);
  }
}

async function startProject(
  docker: Docker,
  request: ProjectStart,
): Promise<SpawnerResult<"project.start">> {
  assertProjectId(request.projectId);
  const labels = projectLabels(request.projectId);
  await Promise.all([
    ensureProjectNetwork(docker, request.projectId, request.localNetwork),
    ensureVolume(docker, projectWorkspaceVolume(request.projectId), labels),
    ensureVolume(docker, projectHomeVolume(request.projectId), labels),
  ]);
  const container = await ensureProjectContainer(docker, request);
  try {
    await container.start();
  } catch (error) {
    if (statusCodeOf(error) !== 304) {
      throw failed("starting the project container", error);
    }
  }
  return { state: "running" };
}

async function stopProject(
  docker: Docker,
  projectId: string,
): Promise<SpawnerResult<"project.stop">> {
  const container = docker.getContainer(projectContainerName(projectId));
  try {
    await container.inspect();
  } catch (error) {
    if (statusCodeOf(error) === 404) return { state: "absent" };
    throw failed("inspecting the project container", error);
  }
  try {
    await container.stop({ t: 10 });
  } catch (error) {
    if (statusCodeOf(error) !== 304) {
      throw failed("stopping the project container", error);
    }
  }
  return { state: "stopped" };
}

function projectNotFound(projectId: string): DriverError {
  return new DriverError(
    "NOT_FOUND",
    `Project "${projectId}" does not exist: start it before this action.`,
  );
}

async function inspectProject(
  docker: Docker,
  projectId: string,
): Promise<SpawnerResult<"project.inspect">> {
  try {
    const info = await docker
      .getContainer(projectContainerName(projectId))
      .inspect();
    return {
      state: stateFromInspect(info),
      memoryBytes: info.HostConfig.Memory,
    };
  } catch (error) {
    if (statusCodeOf(error) === 404) throw projectNotFound(projectId);
    throw failed("inspecting the project container", error);
  }
}

async function removeProject(
  docker: Docker,
  projectId: string,
  keepFiles: boolean,
): Promise<SpawnerResult<"project.remove">> {
  await removeContainer(docker.getContainer(projectContainerName(projectId)));
  if (!keepFiles) {
    await Promise.all([
      removeVolume(docker, projectWorkspaceVolume(projectId)),
      removeVolume(docker, projectHomeVolume(projectId)),
      removeNetwork(docker, projectNetwork(projectId)),
    ]);
  }
  return { state: "absent" };
}

export function createProjectDriver(docker: Docker, lan: LanGuard) {
  return {
    /** The local network rules are tried again first, until they hold. */
    start: async (request: ProjectStart) => {
      await lan.ensure();
      return startProject(docker, request);
    },
    stop: (projectId: string) => stopProject(docker, projectId),
    inspect: (projectId: string) => inspectProject(docker, projectId),
    remove: (projectId: string, keepFiles: boolean) =>
      removeProject(docker, projectId, keepFiles),
    startEditor: (input: Parameters<typeof startEditor>[1]) =>
      startEditor(docker, input),
    exec: (input: Parameters<typeof execInProject>[1]) =>
      execInProject(docker, input),
    readFile: (input: Parameters<typeof readProjectFile>[1]) =>
      readProjectFile(docker, input),
    writeFile: (input: Parameters<typeof writeProjectFile>[1]) =>
      writeProjectFile(docker, input),
  };
}

export type ProjectDriver = ReturnType<typeof createProjectDriver>;
