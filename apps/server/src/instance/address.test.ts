import { once } from "node:events";
import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { assertAddressFree } from "./address.ts";

const host = "127.0.0.1";
let other: Server | undefined;

async function occupy(): Promise<number> {
  other = createServer().listen(0, host);
  await once(other, "listening");
  const address = other.address();
  if (address === null || typeof address === "string") throw new Error("port");
  return address.port;
}

async function release(): Promise<void> {
  if (!other?.listening) return;
  other.close();
  await once(other, "close");
}

describe("assertAddressFree", () => {
  afterEach(release);

  it("refuses to start when another instance holds the address", async () => {
    const port = await occupy();

    await expect(assertAddressFree({ host, port })).rejects.toMatchObject({
      code: "INSTANCE_RUNNING",
      message: expect.stringContaining(`${host}:${port}`),
    });
  });

  it("leaves a free address available to the server", async () => {
    const port = await occupy();
    await release();

    await assertAddressFree({ host, port });
    other = createServer().listen(port, host);
    await once(other, "listening");
    expect(other.listening).toBe(true);
  });
});
