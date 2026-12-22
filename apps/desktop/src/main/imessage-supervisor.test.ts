import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { ImessageSupervisor } from "./imessage-supervisor.ts";

let dir = "";
afterEach(() => rm(dir, { recursive: true, force: true }));

test("bridges the listed connections and starts after existing history", async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-imessage-sup-"));
  await writeFile(join(dir, "token"), "mac-token\n");
  let listed = ["a", "b"];
  const seen: string[] = [];
  const supervisor = new ImessageSupervisor({
    latest: async () => 41,
    readRows: async () => [],
    fetch: async (url, init) => {
      seen.push(`${url} ${new Headers(init?.headers).get("authorization")}`);
      return Response.json(url.endsWith("/gateway/imessage") ? listed : []);
    },
  });
  await supervisor.syncOnce("http://felis.test", dir);
  expect(supervisor.running).toEqual(["a", "b"]);
  expect(seen[0]).toBe("http://felis.test/gateway/imessage Bearer mac-token");

  listed = ["b"];
  await supervisor.syncOnce("http://felis.test", dir);
  expect(supervisor.running).toEqual(["b"]);
  supervisor.stop();
  expect(supervisor.running).toEqual([]);
  await expect(
    readFile(join(dir, "imessage-a.cursor"), "utf8"),
  ).rejects.toThrow();
});

test("restarts while the previous listing is still in flight", async () => {
  dir = await mkdtemp(join(tmpdir(), "felis-imessage-sup-"));
  await writeFile(join(dir, "token"), "mac-token\n");
  let lists = 0;
  const supervisor = new ImessageSupervisor({
    latest: async () => 41,
    readRows: async () => [],
    fetch: async (url) => {
      if (!url.endsWith("/gateway/imessage")) return Response.json([]);
      lists += 1;
      // The first listing never answers.
      if (lists === 1) return new Promise<Response>(() => undefined);
      return Response.json(["a"]);
    },
  });
  supervisor.start("http://felis.test", dir);
  await expect.poll(() => lists).toBe(1);
  supervisor.start("http://felis.test", dir);
  await expect.poll(() => supervisor.running).toEqual(["a"]);
  supervisor.stop();
});
