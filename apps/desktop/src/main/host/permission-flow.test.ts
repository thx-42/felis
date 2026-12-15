import { afterEach, expect, test, vi } from "vitest";
import { PermissionFlow } from "./permission-flow.ts";

afterEach(() => {
  vi.useRealTimers();
});

function setup(enlist = async () => {}) {
  vi.useFakeTimers();
  const allowed = new Set<string>();
  const shown: string[] = [];
  let visible: string | undefined;
  const flow = new PermissionFlow({
    granted: (kind) => allowed.has(kind),
    enlist,
    settings: async () => {},
    show(kind) {
      shown.push(kind);
      visible = kind;
      return () => {
        visible = "done";
      };
    },
    hide() {
      visible = undefined;
    },
    refresh() {},
  });
  return { flow, allowed, shown, visible: () => visible };
}

test("requires both permissions in order and rechecks them before granting", async () => {
  const { flow, allowed, shown, visible } = setup();
  const result = flow.run(Date.now() + 120_000);
  await vi.advanceTimersByTimeAsync(0);
  expect(visible()).toBe("accessibility");
  allowed.add("accessibility");
  await vi.advanceTimersByTimeAsync(3500);
  expect(shown).toEqual(["accessibility", "screen"]);
  allowed.add("screen");
  await vi.advanceTimersByTimeAsync(1000);
  expect(visible()).toBe("done");
  allowed.delete("accessibility");
  await vi.advanceTimersByTimeAsync(2500);
  expect(await result).toBe(false);
  allowed.add("accessibility");
  expect(await flow.run(Date.now() + 1000)).toBe(true);
  expect(visible()).toBeUndefined();
});

test("replacing a pending native prompt cannot reopen its window", async () => {
  const prompt = Promise.withResolvers<void>();
  const { flow, shown, visible } = setup(() => prompt.promise);
  const first = flow.run(Date.now() + 120_000);
  const second = flow.run(Date.now() + 600_000, "screen");
  expect(await first).toBe(false);
  prompt.resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(shown).toEqual(["screen"]);
  flow.close();
  expect(await second).toBe(false);
  expect(visible()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

test("expiry closes the guide and refuses a late grant", async () => {
  const { flow, allowed, visible } = setup();
  const result = flow.run(Date.now() + 1500);
  await vi.advanceTimersByTimeAsync(1500);
  allowed.add("accessibility");
  expect(await result).toBe(false);
  expect(visible()).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
