import type Docker from "dockerode";
import { statusCodeOf } from "../docker-runtime.ts";
import { onImage } from "./recreate.ts";

/**
 * The page that answers at felis's address while felis is stopped: whoever
 * opens it sees that an update runs, not an error. It holds no data.
 */
export function standIn(docker: Docker, serverId: string) {
  const name = `felis-updating-${serverId.slice(0, 12)}`;
  const container = () => docker.getContainer(name);
  return {
    async start(image: string): Promise<void> {
      const info = await docker.getContainer(serverId).inspect();
      const oldImage = await docker.getImage(info.Image).inspect();
      const { options } = onImage(info, oldImage, { ref: image, id: "" });
      const created = await docker.createContainer({
        name,
        Image: image,
        Cmd: ["node", "apps/server/src/instance/updating-page.ts"],
        Healthcheck: { Test: ["NONE"] },
        HostConfig: {
          PortBindings: info.HostConfig.PortBindings,
          NetworkMode: info.HostConfig.NetworkMode,
          RestartPolicy: { Name: "no" },
        },
        ...(options.ExposedPorts && { ExposedPorts: options.ExposedPorts }),
        ...(options.NetworkingConfig && {
          NetworkingConfig: options.NetworkingConfig,
        }),
      });
      await created.start();
    },
    /** The copy is done: the page shows the next step. */
    async installing(): Promise<void> {
      await container()
        .kill({ signal: "SIGUSR2" })
        .catch(() => undefined);
    },
    async remove(): Promise<void> {
      try {
        await container().remove({ force: true });
      } catch (error) {
        if (statusCodeOf(error) !== 404) throw error;
      }
    },
  };
}
