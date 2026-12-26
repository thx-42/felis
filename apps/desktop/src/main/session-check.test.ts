import { afterEach, expect, test, vi } from "vitest";
import {
  createSignedInApp,
  testOrigin,
} from "../../../server/src/api/testing.ts";
import { sessionRefused } from "./session-check.ts";

afterEach(() => vi.unstubAllGlobals());

test("an ended session is refused; an instance out of reach refuses nothing", async () => {
  const server = await createSignedInApp();
  try {
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      server.app.request(url, init),
    );
    expect(await sessionRefused(testOrigin, "ended")).toBe(true);
  } finally {
    await server.cleanup();
  }
  vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));
  expect(await sessionRefused(testOrigin, "kept")).toBe(false);
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed");
  });
  expect(await sessionRefused(testOrigin, "kept")).toBe(false);
});
