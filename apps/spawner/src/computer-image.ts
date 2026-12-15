import type Docker from "dockerode";
import { failed, statusCodeOf } from "./docker-runtime.ts";

export async function pullImage(docker: Docker, image: string): Promise<void> {
  const stream = await docker.pull(image);
  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(stream, (error: Error | null) =>
      error === null ? resolve() : reject(error),
    );
  });
}

/** Pulls under way, so two computers starting at once share one download. */
const pulls = new Map<string, Promise<void>>();

/**
 * Makes sure the computers' image is here. The Mac app has no compose file to
 * pull it, and each of its versions names an image of its own.
 */
export async function ensureImage(
  docker: Docker,
  image: string,
): Promise<void> {
  try {
    await docker.getImage(image).inspect();
    return;
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("inspecting the computers' image", error);
    }
  }
  let pull = pulls.get(image);
  if (!pull) {
    pull = pullImage(docker, image).finally(() => pulls.delete(image));
    pulls.set(image, pull);
  }
  try {
    await pull;
  } catch (error) {
    throw failed(`pulling the image "${image}"`, error);
  }
}
