import type Docker from "dockerode";
import type { Log } from "../connection.ts";
import { statusCodeOf } from "../docker-runtime.ts";
import type { Plan } from "./plan.ts";

/**
 * Removes felis's images that no tag and no container use any more: 4 GB stay
 * behind each version otherwise. The version just downloaded is kept.
 */
export async function removeUnusedImages(
  docker: Docker,
  plan: Pick<Plan, "images">,
  log: Log,
): Promise<void> {
  const pinned = [plan.images.server.pinned, plan.images.computer.pinned];
  const ours = pinned.map((image) => `${image.split("@")[0]}@`);
  for (const image of await docker.listImages()) {
    const digests = image.RepoDigests ?? [];
    const tagged = (image.RepoTags ?? []).some(
      (tag) => !tag.includes("<none>"),
    );
    const unused =
      !tagged &&
      digests.some((digest) => ours.some((repo) => digest.startsWith(repo))) &&
      !digests.some((digest) => pinned.includes(digest));
    if (!unused) continue;
    try {
      await docker.getImage(image.Id).remove();
    } catch (error) {
      // A container still runs on it (409), or it is already gone (404).
      if (![404, 409].includes(statusCodeOf(error) ?? 0)) {
        log("An old image could not be removed.", error);
      }
    }
  }
}
