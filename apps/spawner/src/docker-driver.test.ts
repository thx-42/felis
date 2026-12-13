import Docker from "dockerode";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createDockerDriver } from "./docker-driver.ts";
import { noInstance } from "./instance/instance-driver.ts";
import { createLanGuard } from "./lan-guard.ts";
import { containerName, mcpVolumeName, volumeName } from "./names.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const image = "felis-spawner-test";
const id = `test-${process.pid}`;

/** A tiny image with the `agent` and `mcp` users the driver runs commands as. */
async function buildImage(docker: Docker): Promise<void> {
  const base = docker.getContainer(`${id}-base`);
  await docker
    .pull("debian:13-slim")
    .then(
      (stream: NodeJS.ReadableStream) =>
        new Promise((done) => docker.modem.followProgress(stream, done)),
    );
  await docker.createContainer({
    name: `${id}-base`,
    Image: "debian:13-slim",
    Cmd: [
      "sh",
      "-c",
      "useradd --create-home agent && useradd --uid 1001 --create-home mcp",
    ],
  });
  await base.start();
  await base.wait();
  await base.commit({ repo: image, changes: ['CMD ["sleep", "infinity"]'] });
  await base.remove();
}

/** The same tag now names another image, as after an update. */
async function retagImage(docker: Docker): Promise<void> {
  const name = `${id}-update`;
  const container = await docker.createContainer({ name, Image: image });
  await container.commit({ repo: image, changes: ["ENV UPDATED=1"] });
  await container.remove();
}

async function hasVolume(docker: Docker, name: string): Promise<boolean> {
  try {
    await docker.getVolume(name).inspect();
    return true;
  } catch {
    return false;
  }
}

async function cleanUp(
  docker: Docker,
  driver: ReturnType<typeof createDockerDriver>,
): Promise<void> {
  await driver.remove(id, false);
  await docker.getImage(image).remove({ force: true });
}

async function rebuildsAfterUpdate(
  docker: Docker,
  driver: ReturnType<typeof createDockerDriver>,
): Promise<void> {
  const containerId = async () =>
    (await docker.getContainer(containerName(id)).inspect()).Id;
  const before = await containerId();
  await driver.start(id);
  expect(await containerId()).toBe(before);
  await retagImage(docker);
  expect(await driver.start(id)).toEqual({ state: "running" });
  expect(await containerId()).not.toBe(before);
  expect(
    await driver.readFile({ computerId: id, path: "notes/a.txt", maxBytes: 9 }),
  ).toEqual({ content: "abcd", truncated: false });
}

async function removes(
  docker: Docker,
  driver: ReturnType<typeof createDockerDriver>,
): Promise<void> {
  await driver.remove(id, false);
  const ids = (await driver.list()).map((entry) => entry.computerId);
  expect(ids).not.toContain(id);
  expect(await hasVolume(docker, volumeName(id))).toBe(false);
  expect(await hasVolume(docker, mcpVolumeName(id))).toBe(false);
}

const options = {
  image,
  network: "bridge",
  memoryBytes: 256 * 1024 * 1024,
  nanoCpus: 500_000_000,
};

/** Real rules are never set by tests: they would change the host's firewall. */
const testLanGuard = createLanGuard(
  () => Promise.resolve(),
  () => undefined,
);

describe.skipIf(!enabled)("docker driver, on a real Docker", () => {
  const docker = new Docker();
  const driver = createDockerDriver(docker, options, testLanGuard, noInstance);

  beforeAll(buildImage.bind(null, docker), 180_000);
  afterAll(() => cleanUp(docker, driver));

  test("starts a computer and lists it", async () => {
    expect(await driver.start(id)).toEqual({ state: "running" });
    expect(await driver.list()).toContainEqual({
      computerId: id,
      state: "running",
    });
    expect(await hasVolume(docker, mcpVolumeName(id))).toBe(true);
  });

  test("runs a command as the agent, with its output and exit code", async () => {
    const result = await driver.exec({
      computerId: id,
      command: "whoami; echo err >&2; exit 3",
      timeoutMs: 10_000,
    });
    expect(result).toMatchObject({
      stdout: "agent\n",
      stderr: "err\n",
      exitCode: 3,
      timedOut: false,
    });
  });

  test("stops a command past its time", async () => {
    const result = await driver.exec({
      computerId: id,
      command: "sleep 5",
      timeoutMs: 1000,
    });
    expect(result.timedOut).toBe(true);
  });

  test("writes then reads files, cut at the limit", async () => {
    await driver.writeFile({
      computerId: id,
      path: "notes/a.txt",
      content: "abcd",
    });
    expect(
      await driver.readFile({
        computerId: id,
        path: "notes/a.txt",
        maxBytes: 9,
      }),
    ).toEqual({ content: "abcd", truncated: false });
    expect(
      await driver.readFile({
        computerId: id,
        path: "notes/a.txt",
        maxBytes: 2,
      }),
    ).toEqual({ content: "ab", truncated: true });
  });

  test(
    "rebuilds a computer after an image update, keeping its files",
    () => rebuildsAfterUpdate(docker, driver),
    60_000,
  );

  test("removes the computer and its files", () => removes(docker, driver));
});
