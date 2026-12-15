import Docker from "dockerode";
import { afterAll, describe, expect, test } from "vitest";
import { ensureImage } from "./computer-image.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const docker = new Docker();
/** A few kilobytes, and nothing else here uses it. */
const image = "hello-world:latest";

describe.skipIf(!enabled)("ensureImage", () => {
  afterAll(async () => {
    await docker.getImage(image).remove({ force: true });
  });

  test("pulls a missing image once for two callers", async () => {
    await Promise.all([ensureImage(docker, image), ensureImage(docker, image)]);
    const info = await docker.getImage(image).inspect();
    expect(info.RepoTags).toContain(image);
  }, 60_000);

  test("fails with what was being pulled", async () => {
    await expect(
      ensureImage(docker, "felis-no-such-image:never"),
    ).rejects.toThrow("felis-no-such-image:never");
  }, 60_000);
});
