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
