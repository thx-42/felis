import Docker from "dockerode";
import { afterAll, describe, expect, test } from "vitest";
import { createDockerDriver } from "./docker-driver.ts";
import { noInstance } from "./instance/instance-driver.ts";
import { createLanGuard } from "./lan-guard.ts";
import { containerName } from "./names.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const memory = 1024 ** 3;
const milo = { number: 1, name: "milo", inherits: false };
const nox = { number: 2, name: "nox", inherits: false };
const id = `test-seats-${process.pid}`;

/** Real rules are never set by tests: they would change the host's firewall. */
const testLanGuard = createLanGuard(
  () => Promise.resolve(),
  () => undefined,
);

describe.skipIf(!enabled)("several agents in one computer", () => {
  const docker = new Docker();
  const options = {
    image: process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer",
    network: "bridge",
    nanoCpus: 2_000_000_000,
  };
  const driver = createDockerDriver(docker, options, testLanGuard, noInstance);

  afterAll(() => driver.remove(id, false));

  test("keeps agents apart, except in the shared folder", async () => {
    await driver.start(id, memory);
    const run = (seat: typeof milo, command: string) =>
      driver.exec({ computerId: id, seat, command, timeoutMs: 30_000 });
    await run(
      milo,
      "echo plan > ~/shared/plan; echo mine > /tmp/milo; felis-desktop",
    );
    expect((await run(nox, "cat ~/shared/plan")).stdout).toBe("plan\n");
    expect((await run(nox, "echo more >> ~/shared/plan")).exitCode).toBe(0);
    for (const command of [
      "ls /seats/1/home",
      "ls /seats/1/mcp",
      "cat /tmp/milo",
      "ls /run/felis/1",
      "DISPLAY=:101 xdpyinfo",
    ]) {
      expect((await run(nox, command)).exitCode, command).not.toBe(0);
    }
    // Nor does the agent read what its own MCP servers keep.
    expect((await run(milo, "ls /seats/1/mcp")).exitCode).not.toBe(0);
    expect((await run(milo, "xdpyinfo")).exitCode).toBe(0);
  }, 60_000);

  test("an agent asleep runs nothing while the others go on", async () => {
    const start = (seat: typeof milo) =>
      driver.exec({
        computerId: id,
        seat,
        command:
          "setsid sleep 600 >/dev/null 2>&1 & head -c 20M /dev/zero | tail -c 1",
        timeoutMs: 10_000,
      });
    await Promise.all([start(milo), start(nox)]);
    const awake = async () =>
      (await driver.seatUsage(id)).seats.map((usage) => usage.seat).sort();
    expect(await awake()).toEqual([1, 2]);
    const { seats } = await driver.seatUsage(id);
    // Milo's desktop is open.
    expect(
      seats.find((usage) => usage.seat === 1)?.memoryBytes,
    ).toBeGreaterThan(10 * 1024 * 1024);
    await driver.sleep(id, [1]);
    expect(await awake()).toEqual([2]);
  }, 60_000);

  test("changes the memory of a computer without making it again", async () => {
    const inspect = () => docker.getContainer(containerName(id)).inspect();
    const before = await inspect();
    await driver.start(id, 2 * memory);
    const after = await inspect();
    expect(after.Id).toBe(before.Id);
    expect(after.HostConfig.Memory).toBe(2 * memory);
    await driver.start(id, memory);
  });
});
