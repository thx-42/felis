import type Docker from "dockerode";
import type { Container, ContainerInspectInfo } from "dockerode";
import { failed, statusCodeOf } from "./docker-runtime.ts";

/**
 * Removes a computer built from an earlier image, so that the next one gets
 * what the update brought; its volumes, hence its files and sessions, stay.
 * Without the new image at hand, the computer is kept. One on another network
 * than it should goes too (D-396). Returns whether it went.
 */
export async function removeIfOutdated(
  docker: Docker,
  container: Container,
  info: ContainerInspectInfo,
  { image, network }: { image: string; network?: string },
): Promise<boolean> {
  if (network === undefined || info.HostConfig.NetworkMode === network) {
    try {
      const current = await docker.getImage(image).inspect();
      if (current.Id === info.Image) return false;
    } catch (error) {
      if (statusCodeOf(error) === 404) return false;
      throw failed("inspecting the computers' image", error);
    }
  }
  try {
    await container.remove({ force: true });
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("removing the outdated container", error);
    }
  }
  return true;
}
