import { randomUUID } from "node:crypto";
import type { SignedManifest, SpawnerResult } from "@felis/shared";
import type Docker from "dockerode";
import type { Log } from "../connection.ts";
import { DriverError, failed } from "../docker-runtime.ts";
import { laterManifest, type openManifest, releaseKey } from "./manifest.ts";
import {
  dockerSocket,
  type OwnContainers,
  ownContainers,
  partsOfRef,
  projectOf,
  updatableOf,
} from "./own-containers.ts";
import type { Plan } from "./plan.ts";
import { removeUnusedImages } from "./unused-images.ts";

const runningVersion = () => process.env.FELIS_VERSION ?? "";

const refused = () =>
  new DriverError(
    "REFUSED",
    "This felis does not follow the published releases: update it the way it was installed.",
  );

async function pull(docker: Docker, image: string): Promise<void> {
  const stream = await docker.pull(image);
  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(stream, (error: Error | null) =>
      error === null ? resolve() : reject(error),
    );
  });
}

function planOf(
  own: OwnContainers,
  computerImage: string,
  manifest: ReturnType<typeof openManifest>,
): Plan {
  const server = partsOfRef(own.server.Config.Image);
  const computer = partsOfRef(computerImage);
  if (server === undefined || computer === undefined) throw refused();
  return {
    id: randomUUID(),
    version: manifest.version,
    from: runningVersion(),
    server: own.server.Id,
    spawner: own.spawner.Id,
    images: {
      server: {
        pinned: `${server.repository}@${manifest.images.felis}`,
        tag: own.server.Config.Image,
      },
      computer: {
        pinned: `${computer.repository}@${manifest.images.computer}`,
        tag: computerImage,
      },
    },
  };
}

/** Starts the container that replaces this one; it outlives both. */
async function startReplacer(docker: Docker, own: OwnContainers, plan: Plan) {
  const socket = own.spawner.Mounts.find(
    (mount) => mount.Destination === dockerSocket,
  );
  const data = own.server.Mounts.find((mount) => mount.Destination === "/data");
  if (socket === undefined || data === undefined) throw refused();
  const name = `felis-update-${plan.server.slice(0, 12)}`;
  await docker
    .getContainer(name)
    .remove({ force: true })
    .catch(() => undefined);
  const replacer = await docker.createContainer({
    name,
    Image: plan.images.server.pinned,
    User: "root",
    Cmd: ["node", "apps/spawner/src/instance/replace-main.ts"],
    Env: [`FELIS_PLAN=${JSON.stringify(plan)}`],
    Healthcheck: { Test: ["NONE"] },
    HostConfig: {
      Binds: [
        `${socket.Source}:${dockerSocket}`,
        `${data.Type === "volume" ? data.Name : data.Source}:/data`,
        `${projectOf(own.server)}_update-backup:/backup`,
      ],
      // It comes back after a power cut, to finish or undo what it began.
      RestartPolicy: { Name: "unless-stopped" },
    },
  });
  await replacer.start();
}

/** Replacing felis's own containers by a signed release (D-237). */
export function createInstanceDriver(
  docker: Docker,
  computerImage: string,
  input: { log: Log; key?: string | undefined; self?: string },
) {
  const key = input.key ?? releaseKey();
  const own = () => ownContainers(docker, input.self);

  async function planFor(release: SignedManifest) {
    const containers = await own();
    if (
      containers === undefined ||
      key === undefined ||
      updatableOf(containers, key) !== "yes"
    ) {
      throw refused();
    }
    const manifest = laterManifest(release, key, runningVersion());
    return { containers, plan: planOf(containers, computerImage, manifest) };
  }

  return {
    async describe(): Promise<SpawnerResult<"instance.describe">> {
      return { updatable: updatableOf(await own(), key) };
    },
    async prepare(
      release: SignedManifest,
    ): Promise<SpawnerResult<"instance.prepare">> {
      const { plan } = await planFor(release);
      try {
        await pull(docker, plan.images.server.pinned);
        await pull(docker, plan.images.computer.pinned);
      } catch (error) {
        throw failed("downloading the new version", error);
      }
      await removeUnusedImages(docker, plan, input.log);
      return {};
    },
    async replace(
      release: SignedManifest,
    ): Promise<SpawnerResult<"instance.replace">> {
      const { plan, containers } = await planFor(release);
      await startReplacer(docker, containers, plan);
      return {};
    },
  };
}

export type InstanceDriver = ReturnType<typeof createInstanceDriver>;

/** On a machine that is not felis's own: there is nothing to replace. */
export const noInstance: InstanceDriver = {
  describe: async () => ({ updatable: "unmanaged" }),
  prepare: () => Promise.reject(refused()),
  replace: () => Promise.reject(refused()),
};
