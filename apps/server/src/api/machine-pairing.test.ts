import {
  devicePairedSchema,
  machinePairingSchema,
  machinesSchema,
} from "@felis/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

beforeEach(async () => {
  server = await createSignedInApp({ pairDevice: true });
});

afterEach(async () => {
  await server.cleanup();
});

test("another account cannot open a pairing code", async () => {
  const other = await server.signInSecondAccount();

  const response = await other.post("/api/machines/pairing", {});

  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "INSTANCE_ADMIN_ONLY" });
});

test("the administrator's code pairs a computer, which joins the machines", async () => {
  const opened = await server.browser.post("/api/machines/pairing", {});
  expect(opened.status).toBe(201);
  const { code, expiresAt } = machinePairingSchema.parse(await opened.json());
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

  const paired = await server.app.request("/spawner/pair", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      code: code.toLowerCase().replace("-", ""),
      name: "MacBook",
      os: "macOS 26",
      arch: "arm64",
    }),
  });
  expect(paired.status).toBe(201);
  const result = devicePairedSchema.parse(await paired.json());
  expect(result.token).not.toBe("");

  const { machines } = machinesSchema.parse(
    await (await server.browser.get("/api/instance/machines")).json(),
  );
  expect(machines.find((entry) => entry.id === result.machineId)).toMatchObject(
    {
      name: "MacBook",
      kind: "device",
      state: "offline",
    },
  );
});
