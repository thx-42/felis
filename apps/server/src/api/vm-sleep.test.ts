import { projectSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { machine, vmRun } from "../db/schema.ts";
import { sleepIdleMachines } from "../machines/vm/vm-sleep.ts";
import {
  json,
  later,
  machineRow,
  serverWithProject,
  sleepDeps,
  useVmApp,
  vmProviders,
} from "./vm-testing-app.ts";

const app = useVmApp();

test.each(vmProviders)(
  "a server with no started project sleeps after its delay: image kept, server deleted ($kind)",
  async (provider) => {
    const { machineId } = await serverWithProject(provider);

    expect(await sleepIdleMachines(sleepDeps(), later(1))).toEqual([]);
    expect(await sleepIdleMachines(sleepDeps(), later(3))).toEqual([machineId]);

    const row = machineRow(machineId);
    expect(row).toMatchObject({ state: "asleep", externalId: null });
    expect(row?.imageId).toEqual(expect.any(String));
    const calls = app.fake?.calls.map((call) => `${call.method} ${call.path}`);
    expect(calls?.some((call) => call.startsWith("DELETE"))).toBe(true);
    const runs = app.server.db
      .select()
      .from(vmRun)
      .where(eq(vmRun.machineId, machineId))
      .all();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.endedAt).not.toBeNull();
    expect(runs[0]?.hourlyPrice).toBeGreaterThan(0);
  },
);

test.each(vmProviders)(
  "starting a project wakes its asleep server with the same host key, then deletes the image ($kind)",
  async (provider) => {
    const { machineId, at } = await serverWithProject(provider);
    const fingerprint = machineRow(machineId)?.hostKeyFingerprint;
    await sleepIdleMachines(sleepDeps(), later(3));
    const imageId = machineRow(machineId)?.imageId ?? "";

    const response = await app.server.browser.post(`${at}/start`, {});

    expect(response.status).toBe(200);
    const started = projectSchema.parse(
      ((await json(response)) as { project: unknown }).project,
    );
    expect(started.state).toBe("running");
    expect(app.fake?.created).toHaveLength(2);
    expect(String(app.fake?.created[1]?.image)).toBe(imageId);
    expect(app.booted[1]?.fingerprint).toBe(fingerprint);
    expect(app.booted[1]?.commands).toContain("cloud-init status --wait");
    expect(machineRow(machineId)).toMatchObject({
      state: "online",
      imageId: null,
      hostKeyFingerprint: fingerprint,
    });
    const calls = app.fake?.calls.map((call) => `${call.method} ${call.path}`);
    expect(calls).toContain(provider.imageDeleted(imageId));
    expect(app.asked).toContain("project.start");
  },
);

test.each(vmProviders)(
  "a create whose reply is lost removes the provider's server ($kind)",
  async (provider) => {
    const { accountId, keyRef } = await serverWithProject(provider);
    if (!app.fake) throw new Error("no provider fake");
    const before = app.server.db.select().from(machine).all().length;
    app.fake.failedCreateReplies = 1;

    const response = await app.server.browser.post(
      "/api/instance/machines/vm",
      {
        accountId,
        name: "Lost",
        size: provider.size,
        keyRef,
      },
    );

    expect(response.ok).toBe(false);
    expect(app.fake.created).toHaveLength(2);
    expect(
      app.fake.calls.filter((call) => call.method === "DELETE"),
    ).toHaveLength(1);
    expect(app.server.db.select().from(machine).all()).toHaveLength(before);
  },
);

test.each(vmProviders)(
  "a wake whose create reply is lost removes the provider's server and stays asleep ($kind)",
  async (provider) => {
    const { machineId, at } = await serverWithProject(provider);
    await sleepIdleMachines(sleepDeps(), later(3));
    if (!app.fake) throw new Error("no provider fake");
    const deletes = app.fake.calls.filter((call) => call.method === "DELETE");
    const before = deletes.length;
    app.fake.failedCreateReplies = 1;

    const response = await app.server.browser.post(`${at}/start`, {});

    expect(response.ok).toBe(false);
    expect(app.fake.created).toHaveLength(2);
    expect(
      app.fake.calls.filter((call) => call.method === "DELETE"),
    ).toHaveLength(before + 1);
    expect(machineRow(machineId)).toMatchObject({
      state: "asleep",
      externalId: null,
    });
  },
);

test("an old image that could not be deleted never stands for the server's work", async () => {
  const hetzner = vmProviders[0];
  if (!hetzner) throw new Error("no Hetzner case");
  const { machineId, at } = await serverWithProject(hetzner);
  await sleepIdleMachines(sleepDeps(), later(3));
  const first = machineRow(machineId)?.imageId ?? "";
  if (app.fake && "refusedImageDeletes" in app.fake) {
    app.fake.refusedImageDeletes = 1;
  }

  // Awake, though the provider refused to delete the old image.
  expect((await app.server.browser.post(`${at}/stop`, {})).status).toBe(200);
  expect((await app.server.browser.post(`${at}/start`, {})).status).toBe(200);
  expect(machineRow(machineId)).toMatchObject({
    state: "online",
    imageId: null,
    staleImageId: first,
  });

  // The next sleep captures the server again, then cleans the old image.
  await app.server.browser.post(`${at}/stop`, {});
  await sleepIdleMachines(sleepDeps(), later(6));
  const row = machineRow(machineId);
  expect(row?.imageId).toEqual(expect.any(String));
  expect(row?.imageId).not.toBe(first);
  expect(row?.staleImageId).toBeNull();
});
