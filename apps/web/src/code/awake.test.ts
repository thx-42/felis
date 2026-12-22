import type { ProjectState } from "@felis/shared";
import { expect, test } from "vitest";
import { awake } from "./awake.ts";

/** Reads these states one after the other, then the last one for ever. */
function run(states: ProjectState[], prepared: boolean[] = [true]) {
  let starts = 0;
  let clock = 0;
  const next = <T>(list: T[]) =>
    (list.length > 1 ? list.shift() : list[0]) as T;
  return awake({
    read: async () => next(states),
    start: async () => {
      starts += 1;
    },
    prepared: async () => next(prepared),
    pause: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  }).then((outcome) => ({ outcome, starts, clock }));
}

test("a running project is ready at once, without being started", async () => {
  expect(await run(["running"])).toEqual({
    outcome: "ready",
    starts: 0,
    clock: 0,
  });
});

test("a sleeping one is started once, then waited for", async () => {
  const { outcome, starts } = await run(
    ["stopped", "starting", "starting", "running"],
    [false],
  );
  expect({ outcome, starts }).toEqual({ outcome: "ready", starts: 1 });
});

test("one being stopped is started once it is off; one already starting is not started again", async () => {
  expect((await run(["stopping", "stopped", "running"])).starts).toBe(1);
  expect((await run(["starting", "running"])).starts).toBe(0);
});

test("a repository still being fetched is waited for", async () => {
  const { outcome, clock } = await run(["running"], [false, false, true]);
  expect(outcome).toBe("ready");
  expect(clock).toBeGreaterThan(0);
  // One whose setup never says it is done does not hold the message for ever.
  expect(await run(["running"], [false])).toMatchObject({
    outcome: "ready",
    clock: 60_000,
  });
});

test("falling back to error, an archive and ten minutes without an answer are failures", async () => {
  expect(await run(["error", "starting", "error"])).toMatchObject({
    outcome: "failed",
    starts: 1,
  });
  expect((await run(["archived"])).outcome).toBe("failed");
  expect((await run(["stopped", "starting"])).outcome).toBe("timeout");
});
