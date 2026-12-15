import { hostname } from "node:os";
import type { Updatable } from "@felis/shared";
import type Docker from "dockerode";
import type { ContainerInspectInfo } from "dockerode";
import { statusCodeOf } from "../docker-runtime.ts";

const projectLabel = "com.docker.compose.project";
const serviceLabel = "com.docker.compose.service";
export const dockerSocket = "/var/run/docker.sock";

/** felis's two containers, as compose created them. */
export type OwnContainers = {
  spawner: ContainerInspectInfo;
  server: ContainerInspectInfo;
};

/** The compose project of a container, which names its volumes. */
export const projectOf = (info: ContainerInspectInfo): string | undefined =>
  info.Config.Labels[projectLabel];

/** "ghcr.io/thx-42/felis:latest" → its repository and its tag. */
export function partsOfRef(
  ref: string,
): { repository: string; tag: string } | undefined {
  const match = /^(.+\/[^/:@]+):([\w][\w.-]*)$/.exec(ref);
  const [, repository, tag] = match ?? [];
  return repository === undefined || tag === undefined
    ? undefined
    : { repository, tag };
}

/** This spawner's container and felis's, or undefined outside of compose. */
export async function ownContainers(
  docker: Docker,
  self = hostname(),
): Promise<OwnContainers | undefined> {
  let spawner: ContainerInspectInfo;
  try {
    spawner = await docker.getContainer(self).inspect();
  } catch (error) {
    // Not in a container: a paired computer, or the Mac app's own node.
    if (statusCodeOf(error) === 404) return undefined;
    throw error;
  }
  const project = projectOf(spawner);
  if (project === undefined) return undefined;
  const [found, ...more] = await docker.listContainers({
    filters: {
      label: [`${projectLabel}=${project}`, `${serviceLabel}=felis`],
    },
  });
  // Several servers on one database do not exist: refuse to guess.
  if (found === undefined || more.length > 0) return undefined;
  return { spawner, server: await docker.getContainer(found.Id).inspect() };
}

const mounts = (info: ContainerInspectInfo, at: string) =>
  info.Mounts.some((mount) => mount.Destination === at);

/**
 * Whether these containers follow our releases: the same published image for
 * both, on a moving tag, with what a replacement needs.
 */
export function updatableOf(
  own: OwnContainers | undefined,
  key: string | undefined,
): Updatable {
  if (own === undefined || key === undefined) return "unmanaged";
  const server = partsOfRef(own.server.Config.Image);
  if (
    server === undefined ||
    own.spawner.Config.Image !== own.server.Config.Image ||
    !mounts(own.server, "/data") ||
    !mounts(own.spawner, dockerSocket)
  ) {
    return "unmanaged";
  }
  return ["latest", "nightly"].includes(server.tag) ? "yes" : "pinned";
}
