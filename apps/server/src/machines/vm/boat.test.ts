import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { boatClient } from "./boat.ts";

test("a provider that never answers is given up after the call's limit", async () => {
  // Takes the connection, answers nothing.
  const silent = createServer(() => undefined);
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  const { port } = silent.address() as AddressInfo;
  const boat = boatClient({
    apiKey: "boat-test-key",
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requestTimeoutMs: 100,
  });
  const started = Date.now();
  await expect(boat.state("box")).rejects.toMatchObject({
    code: "VM_PROVIDER_FAILED",
  });
  expect(Date.now() - started).toBeLessThan(5_000);
  silent.closeAllConnections();
  await new Promise<void>((resolve) => silent.close(() => resolve()));
});
