import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { dockerSource } from "./docker-source.ts";

let github: Server | undefined;

afterEach(() => {
  github?.close();
});

const digest = `sha256:${"a".repeat(64)}`;

/** GitHub with one release, and the spawner's requests as they came. */
async function releases(tag: string, files = true) {
  const manifest = JSON.stringify({
    version: "1.4.0",
    images: { felis: digest, computer: digest },
    highlights: [],
  });
  const served: Record<string, string> = { "/m": manifest, "/s": "c2ln\n" };
  github = createServer((request, response) => {
    const at = (path: string) => `http://${request.headers.host}${path}`;
    const assets = [
      { name: "felis-update.json", browser_download_url: at("/m") },
      { name: "felis-update.json.sig", browser_download_url: at("/s") },
    ];
    const latest = { tag_name: tag, assets: files ? assets : [] };
    response.end(served[request.url ?? ""] ?? JSON.stringify(latest));
  });
  await new Promise<void>((resolve) =>
    github?.listen(0, "127.0.0.1", () => resolve()),
  );
  const { port } = github.address() as AddressInfo;
  const asked: { type: string }[] = [];
  const link = {
    connected: () => true,
    request: async (request: { type: string }) => {
      asked.push(request);
      return {} as never;
    },
  };
  const source = dockerSource(link, `http://127.0.0.1:${port}/latest`);
  return { source, asked, release: { manifest, signature: "c2ln" } };
}

test("a later release is downloaded, then installed as it was signed", async () => {
  const { source, asked, release } = await releases("v1.4.0");
  const ready = await source.fetchLater("1.3.0");
  expect(ready?.version).toBe("1.4.0");
  expect(asked).toMatchObject([{ type: "instance.prepare", release }]);
  await ready?.install();
  expect(asked[1]).toEqual({ type: "instance.replace", release });
});

test("the same version, or a release without a signed manifest, is no update", async () => {
  const same = await releases("v1.4.0");
  expect(await same.source.fetchLater("1.4.0")).toBeUndefined();
  github?.close();
  const unsigned = await releases("v1.4.0", false);
  expect(await unsigned.source.fetchLater("1.3.0")).toBeUndefined();
  expect([...same.asked, ...unsigned.asked]).toEqual([]);
});
