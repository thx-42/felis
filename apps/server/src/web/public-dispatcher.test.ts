import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fetch } from "undici";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { publicDispatcher } from "./public-dispatcher.ts";

function appErrorOf(error: unknown): AppError | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof AppError) return current;
    current = current.cause;
  }
  return undefined;
}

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
