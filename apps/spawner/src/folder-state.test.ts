import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { createStateStore } from "./folder-state.ts";

let base: string | undefined;
afterEach(async () => {
  if (base) await rm(base, { recursive: true, force: true });
});

test("a read during changes sees a whole state, never half a file", async () => {
  base = await mkdtemp(join(tmpdir(), "felis-state-"));
  const store = createStateStore(base);
  await store.change("steady", "running");
  let changing = true;
  const changes = (async () => {
    for (let index = 0; index < 100; index += 1) {
      await store.change("other", index % 2 ? "running" : "stopped");
    }
    changing = false;
  })();
  while (changing) {
    expect((await store.read()).steady).toBe("running");
  }
  await changes;
  expect(await readdir(base)).toEqual(["state.json"]);
});
