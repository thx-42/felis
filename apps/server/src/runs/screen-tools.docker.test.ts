import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { ComputerAccess } from "../computers/access.ts";
import { type ComputerToolName, runComputerTool } from "./computer-tools.ts";

const enabled = process.env.FELIS_TEST_DOCKER === "1";
const image = process.env.FELIS_COMPUTER_IMAGE ?? "felis-computer";
const name = `felis-screen-test-${process.pid}`;
const docker = promisify(execFile);
const seat = [
  "FELIS_SEAT=1",
  "DISPLAY=:101",
  "XAUTHORITY=/run/felis/1/Xauthority",
  "HOME=/seats/1/home",
  "TMPDIR=/run/felis/1/tmp",
].flatMap((entry) => ["-e", entry]);

/** Commands as the spawner runs them for a seat: its user, home and display. */
const inSeat = async (command: string) => {
  const args = ["exec", "-u", "20002", "-w", "/seats/1/home", ...seat, name];
  try {
    const done = await docker("docker", [...args, "bash", "-lc", command], {
      maxBuffer: 4_000_000,
    });
    return { ...done, exitCode: 0 };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { ...failed, exitCode: failed.code };
  }
};

const access: ComputerAccess = {
  async exec(_agent, { command }) {
    const done = await inSeat(command);
    return { ...done, truncated: false, timedOut: false, durationMs: 0 };
  },
  async readFile(_agent, { path }) {
    const { stdout } = await inSeat(`cat -- '${path}'`);
    return { content: stdout, truncated: false };
  },
  writeFile: () => Promise.reject(new Error("not used by the screen tools")),
};

const call = async (toolName: ComputerToolName, input: unknown) => {
  const outcome = await runComputerTool(
    access,
    "moka",
    { toolName, input },
    "en",
  );
  expect(outcome.failed, outcome.forModel).toBe(false);
  return outcome;
};

const settled = () => new Promise((done) => setTimeout(done, 1500));

describe.skipIf(!enabled)("the screen of a real computer", () => {
  beforeAll(async () => {
    await docker("docker", ["run", "-d", "--rm", "--name", name, image]);
    const addSeat = ["exec", "-u", "root", name, "felis-seat", "add", "1"];
    await docker("docker", [...addSeat, "moka"]);
  }, 60_000);

  afterAll(async () => {
    await docker("docker", ["rm", "-f", name]);
  });

  test("opens a program, types into it and shows it", async () => {
    await call("screen_open", { command: "cat > typed.txt" });
    await settled();
    // The new window is in front, even on a desktop started by this call.
    const front = await inSeat("xdotool getwindowfocus getwindowname");
    expect(front.stdout).toContain("open-");
    const text = "l’été : \"$HOME\" `id` 'fin'";
    await call("screen_type", { text });
    await call("screen_key", { keys: ["Return"] });
    await call("screen_key", { keys: ["ctrl", "d"] });
    await settled();
    expect((await inSeat("cat typed.txt")).stdout).toBe(`${text}\n`);

    const shot = await call("screen_screenshot", {});
    expect(shot.forModel).toContain("1280x800");
    expect(shot.images?.[0]?.mimeType).toBe("image/jpeg");
    // A JPEG starts with FF D8 FF.
    expect(shot.images?.[0]?.data.startsWith("/9j/")).toBe(true);
  }, 90_000);

  test("moves, clicks, drags and scrolls where asked", async () => {
    const where = async () =>
      (await inSeat("xdotool getmouselocation")).stdout.split(" screen")[0];
    await call("screen_move", { x: 200, y: 300 });
    expect(await where()).toBe("x:200 y:300");
    await call("screen_click", { x: 640, y: 400, button: "right" });
    expect(await where()).toBe("x:640 y:400");
    await call("screen_drag", { x: 10, y: 40, toX: 500, toY: 500 });
    expect(await where()).toBe("x:500 y:500");
    await call("screen_scroll", { x: 300, y: 200, dy: 3, dx: -1 });
    expect(await where()).toBe("x:300 y:200");
  }, 60_000);
});
