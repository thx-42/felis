import Docker from "dockerode";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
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

const docker = new Docker();
const options = {
  image: process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer",
  network: "bridge",
  nanoCpus: 2_000_000_000,
};
const driver = createDockerDriver(docker, options, testLanGuard, noInstance);

const run = (seat: typeof milo, command: string) =>
  driver.exec({ computerId: id, seat, command, timeoutMs: 30_000 });

beforeAll(async () => {
  if (enabled) await driver.start(id, memory, true);
}, 60_000);

afterAll(async () => {
  if (enabled) await driver.remove(id, false);
});

describe.skipIf(!enabled)("the files of several agents in one computer", () => {
  test("keeps agents apart, except in the shared folder", async () => {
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

  test("shares what is copied, moved or cloned, and keeps the rest private", async () => {
    await driver.writeFile({
      computerId: id,
      seat: milo,
      path: "moved.md",
      content: "moved",
    });
    const made = await run(
      milo,
      `echo copied > copied.md && cp copied.md ~/shared/ && mv moved.md ~/shared/ &&
       mkdir -p notes/day && echo deep > notes/day/a.md && mv notes ~/shared/ &&
       git init -q ~/shared/project && echo secret > ~/.ssh/config && stat -c %a ~/.ssh/config`,
    );
    expect(made).toMatchObject({ exitCode: 0, stdout: "600\n" });
    for (const command of [
      "echo more >> ~/shared/copied.md",
      "echo more >> ~/shared/moved.md",
      "echo more >> ~/shared/notes/day/a.md",
      "touch ~/shared/notes/day/b.md",
      "git -C ~/shared/project status",
      "touch /home/agent/old-path",
    ]) {
      expect(await run(nox, command), command).toMatchObject({ exitCode: 0 });
    }
  });

  test("the files of the old home are found where they were", async () => {
    const heir = { number: 3, name: "ada", inherits: true };
    await run(
      milo,
      "mkdir -p ~/shared/rapports; echo ok > ~/shared/rapports/j",
    );
    for (const path of [
      "rapports/j",
      "~/rapports/j",
      "/home/agent/rapports/j",
    ]) {
      expect((await run(heir, `cat ${path}`)).stdout, path).toBe("ok\n");
    }
  });
});

describe.skipIf(!enabled)("a computer made again by an update", () => {
  test("seats made before the sharing rule get it when they come back", async () => {
    await run(milo, "mkdir -p old/day && echo old > old/day/a.md");
    const asRoot = await docker.getContainer(containerName(id)).exec({
      Cmd: ["sh", "-c", "setfacl -R -b /seats/1/home; rm /seats/1/.shares"],
      User: "0",
      AttachStdout: true,
    });
    const stream = await asRoot.start({});
    await new Promise((done) => stream.on("end", done).resume());
    // As an update does: the same files, in a new container.
    await docker.getContainer(containerName(id)).remove({ force: true });
    await driver.start(id, memory, true);
    await run(
      milo,
      "mv old ~/shared/ && echo new > new.md && mv new.md ~/shared/",
    );
    for (const file of ["old/day/a.md", "new.md"]) {
      const edit = await run(nox, `echo more >> ~/shared/${file}`);
      expect(edit, file).toMatchObject({ exitCode: 0 });
    }
    expect((await run(nox, "ls /seats/1/home")).exitCode).not.toBe(0);
    expect((await run(milo, "stat -c %a ~/.ssh")).stdout).toBe("700\n");
  }, 60_000);
});

describe.skipIf(!enabled)("the life of several agents in one computer", () => {
  test("a screen whose relay died opens again", async () => {
    const own = (command: string) => run(milo, command);
    const relay = async () => (await own("pgrep -u milo -x x11vnc")).stdout;
    await own("felis-desktop");
    await expect.poll(relay, { timeout: 10_000 }).not.toBe("");
    const before = await relay();
    await own("pkill -KILL -x x11vnc");
    await expect.poll(relay, { timeout: 10_000 }).not.toMatch(/^$/);
    expect(await relay()).not.toBe(before);
    await expect
      .poll(async () => (await own("test -S /run/felis/1/vnc.sock")).exitCode, {
        timeout: 10_000,
      })
      .toBe(0);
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
    await driver.start(id, 2 * memory, true);
    const after = await inspect();
    expect(after.Id).toBe(before.Id);
    expect(after.HostConfig.Memory).toBe(2 * memory);
    await driver.start(id, memory, true);
  });
});
