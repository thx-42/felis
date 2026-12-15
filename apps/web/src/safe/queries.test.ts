// @vitest-environment happy-dom
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetSafe, lockOnLeave, lockSafe } from "./queries.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "sendBeacon");
});

function seededClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(["safe", "ws", "item", "item-1"], {
    fields: { kind: "secret", value: "s3cr3t" },
  });
  client.setQueryData(["safe", "ws", "contents"], {
    safes: [{ id: "ws", name: null }],
  });
  client.setQueryData(["safe-state"], {
    unlocked: true,
    remainingMs: 60_000,
    twoFactor: true,
  });
  return client;
}

describe("locking the safe", () => {
  it("purges cached secrets immediately even when the lock request fails", async () => {
    const client = seededClient();
    let rejectFetch: ((error: Error) => void) | undefined;
    const pending = new Promise<Response>((_resolve, reject) => {
      rejectFetch = reject;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => pending),
    );

    const locking = lockSafe(client);
    expect(
      client.getQueryData(["safe", "ws", "item", "item-1"]),
    ).toBeUndefined();
    expect(client.getQueryData(["safe", "ws", "contents"])).toBeUndefined();
    expect(client.getQueryData(["safe-state"])).toMatchObject({
      unlocked: false,
      remainingMs: null,
    });

    rejectFetch?.(new Error("network down"));
    await expect(locking).resolves.toBeUndefined();
    expect(
      client.getQueryData(["safe", "ws", "item", "item-1"]),
    ).toBeUndefined();
  });

  it("forgets the safe and sends the beacon when the page is left", () => {
    const client = seededClient();
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: beacon,
    });

    lockOnLeave(client);

    expect(
      client.getQueryData(["safe", "ws", "item", "item-1"]),
    ).toBeUndefined();
    expect(client.getQueryData(["safe-state"])).toMatchObject({
      unlocked: false,
      remainingMs: null,
    });
    expect(beacon).toHaveBeenCalledWith("/api/safe/lock");
  });

  it("forgets the safe without requiring a pending state", () => {
    const client = new QueryClient();
    client.setQueryData(["safe", "ws", "contents"], { safes: [] });
    forgetSafe(client);
    expect(client.getQueryData(["safe", "ws", "contents"])).toBeUndefined();
  });
});
