import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fetch } from "undici";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { isPublicAddress, publicDispatcher } from "./public-dispatcher.ts";

function appErrorOf(error: unknown): AppError | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof AppError) return current;
    current = current.cause;
  }
  return undefined;
}

test("refuses private, reserved and mapped addresses, accepts public ones", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "0.0.0.0",
  ]) {
    expect(isPublicAddress(address)).toBe(false);
  }
  expect(isPublicAddress("93.184.216.34")).toBe(true);
  expect(isPublicAddress("2606:4700::1111")).toBe(true);
});

test("the public dispatcher refuses a private literal or resolved address", async () => {
  const server = createServer((_request, response) => response.end("ok"));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const { port } = server.address() as AddressInfo;
    for (const host of ["127.0.0.1", "localhost"]) {
      let caught: unknown;
      try {
        await fetch(`http://${host}:${port}/`, {
          dispatcher: publicDispatcher,
        });
      } catch (error) {
        caught = error;
      }
      expect(appErrorOf(caught)).toMatchObject({
        code: "WEB_FETCH_PRIVATE",
        params: { host },
      });
    }
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});
