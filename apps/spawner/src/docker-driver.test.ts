import Docker from "dockerode";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createDockerDriver } from "./docker-driver.ts";
import { noInstance } from "./instance/instance-driver.ts";
import { createLanGuard } from "./lan-guard.ts";
import {
  containerName,
  mcpVolumeName,
  seatsVolumeName,
  volumeName,
} from "./names.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const source = process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer";
const image = "felis-spawner-test";
const memory = 1024 ** 3;
const milo = { number: 1, name: "milo", inherits: false };
const id = `test-${process.pid}`;

/** A tag of its own, which the test can move without touching the real one. */
async function tagImage(docker: Docker): Promise<void> {
  await docker.getImage(source).tag({ repo: image });
}

/** The same tag now names another image, as after an update. */
async function retagImage(docker: Docker): Promise<void> {
  const name = `${id}-update`;
  const container = await docker.createContainer({ name, Image: image });
  await container.commit({ repo: image, changes: ["ENV UPDATED=1"] });
  await container.remove({ v: true });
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
  await driver.start(id, memory, true);
  expect(await containerId()).toBe(before);
  await retagImage(docker);
  expect(await driver.start(id, memory, true)).toEqual({ state: "running" });
  expect(await containerId()).not.toBe(before);
  expect(
    await driver.readFile({
      computerId: id,
      seat: milo,
      path: "notes/a.txt",
      maxBytes: 9,
    }),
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
  expect(await hasVolume(docker, seatsVolumeName(id))).toBe(false);
}

const options = {
  image,
  network: "bridge",
  nanoCpus: 2_000_000_000,
};

/** Real rules are never set by tests: they would change the host's firewall. */
const testLanGuard = createLanGuard(
  () => Promise.resolve(),
  () => undefined,
);

describe.skipIf(!enabled)("docker driver, on a real Docker", () => {
  const docker = new Docker();
  const driver = createDockerDriver(docker, options, testLanGuard, noInstance);

  beforeAll(tagImage.bind(null, docker), 180_000);
  afterAll(() => cleanUp(docker, driver));

  test("starts a computer and lists it", async () => {
    expect(await driver.start(id, memory, true)).toEqual({ state: "running" });
    expect(await driver.list()).toContainEqual({
      computerId: id,
      state: "running",
    });
    expect(await hasVolume(docker, mcpVolumeName(id))).toBe(true);
  });

  test("runs a command as the agent, with its output and exit code", async () => {
    const result = await driver.exec({
      computerId: id,
      seat: milo,
      command: "whoami; echo err >&2; exit 3",
      timeoutMs: 10_000,
    });
    expect(result).toMatchObject({
      stdout: "milo\n",
      stderr: "err\n",
      exitCode: 3,
      timedOut: false,
    });
  });

  test("stops a command past its time", async () => {
    const result = await driver.exec({
      computerId: id,
      seat: milo,
      command: "sleep 5",
      timeoutMs: 1000,
    });
    expect(result.timedOut).toBe(true);
  });

  test("writes then reads files, cut at the limit", async () => {
    await driver.writeFile({
      computerId: id,
      seat: milo,
      path: "notes/a.txt",
      content: "abcd",
    });
    const read = (maxBytes: number) =>
      driver.readFile({
        computerId: id,
        seat: milo,
        path: "notes/a.txt",
        maxBytes,
      });
    expect(await read(9)).toEqual({ content: "abcd", truncated: false });
    expect(await read(2)).toEqual({ content: "ab", truncated: true });
  });

  test(
    "rebuilds a computer after an image update, keeping its files",
    () => rebuildsAfterUpdate(docker, driver),
    60_000,
  );

  test("does not restart a stale computer when its new image is missing", () =>
    refusesStaleComputer(docker, driver));

  test("removes the computer and its files", () => removes(docker, driver));
});

async function refusesStaleComputer(
  docker: Docker,
  driver: ReturnType<typeof createDockerDriver>,
): Promise<void> {
  await driver.stop(id);
  const updated = createDockerDriver(
    docker,
    { ...options, image: "127.0.0.1:1/felis:missing" },
    testLanGuard,
    noInstance,
  );
  await expect(updated.start(id, memory, true)).rejects.toThrow(
    "felis:missing",
  );
  expect(
    (await docker.getContainer(containerName(id)).inspect()).State.Running,
  ).toBe(false);
}
