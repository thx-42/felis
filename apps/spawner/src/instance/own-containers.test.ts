import type { ContainerInspectInfo } from "dockerode";
import { expect, test } from "vitest";
import { updatableOf } from "./own-containers.ts";

/** felis as compose creates it, following that tag: only what is read. */
function following(tag: string) {
  const Config = { Image: `ghcr.io/thx-42/felis:${tag}` };
  const container = (at: string) =>
    ({
      Config,
      Mounts: [{ Destination: at }],
    }) as unknown as ContainerInspectInfo;
  return {
    server: container("/data"),
    spawner: container("/var/run/docker.sock"),
  };
}

test("felis follows latest and nightly; a version tag pins it", () => {
  const of = (tag: string) => updatableOf(following(tag), "key");
  expect([of("latest"), of("nightly"), of("0.4.0")]).toEqual([
    "yes",
    "yes",
    "pinned",
  ]);
});
