import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { freePort } from "./local-files.ts";
import { isOwnInstance } from "./local-origin.ts";

const local = "http://localhost:41000";

test("a loopback address left behind by the local server is still ours", async () => {
  const dead = `http://localhost:${await freePort()}`;
  expect(await isOwnInstance(dead, local)).toBe(true);
  expect(await isOwnInstance(local, local)).toBe(true);
  // No local instance on this computer: nothing to fall back to.
  expect(await isOwnInstance(dead, undefined)).toBe(false);
  expect(await isOwnInstance("https://felis.example.com", local)).toBe(false);
});

test("a development server answering on loopback stays someone else's", async () => {
  const server = createServer((_req, res) => res.end("hello"));
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  try {
    const { port } = server.address() as AddressInfo;
    expect(await isOwnInstance(`http://localhost:${port}`, local)).toBe(false);
  } finally {
    await new Promise((done) => server.close(done));
  }
});
