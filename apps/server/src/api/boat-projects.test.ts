import { projectSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { project } from "../db/schema.ts";
import {
  boatApiKey,
  boatProject,
  json,
  machineOf,
  onlySandbox,
  useBoatApp,
} from "./boat-testing-app.ts";

const app = useBoatApp();

test("starting creates the VM, authorizes the key, installs felis-node and starts the project", async () => {
  const { created, post } = await boatProject();

  const response = await post("/start");

  expect(response.status).toBe(200);
  expect(
    projectSchema.parse(
      ((await json(response)) as { project: unknown }).project,
    ).state,
  ).toBe("running");
  expect(app.fake.created).toEqual([
    expect.objectContaining({ type: "small", ttlSeconds: null }),
  ]);
  const box = onlySandbox();
  expect(box.ssh?.files.has("/home/dev/.felis-node/token")).toBe(true);
  expect(machineOf(created.machineId)).toMatchObject({
    externalId: box.id,
    state: "online",
    username: "user",
    hostKeyFingerprint: box.fingerprints[0],
  });
  expect(app.tunnels).toContain(`ensure ${created.machineId}`);
  expect(app.requests.map((request) => request.type)).toContain(
    "project.start",
  );
});

test("stopping stops the VM; starting again resumes it and checks its new host key", async () => {
  const { created, post } = await boatProject();
  expect((await post("/start")).status).toBe(200);

  expect((await post("/stop")).status).toBe(200);
  const box = onlySandbox();
  expect(box.state).toBe("archived");
  expect(machineOf(created.machineId)?.spawnerTokenHash).toBeNull();
  expect(app.requests.map((request) => request.type)).toContain("project.stop");

  expect((await post("/start")).status).toBe(200);
  expect(app.fake.created).toHaveLength(1);
  expect(app.fake.calls).toContain(`POST /api/v1/sandboxes/${box.id}/resume`);
  expect(box.fingerprints).toHaveLength(2);
  expect(box.fingerprints[1]).not.toBe(box.fingerprints[0]);
  expect(machineOf(created.machineId)?.hostKeyFingerprint).toBe(
    box.fingerprints[1],
  );
});

test("a host key other than the one boat's API gives is refused, and the VM stopped", async () => {
  const { created, post } = await boatProject();
  app.fake.lie = true;

  const response = await post("/start");

  expect(response.status).toBe(409);
  expect(await json(response)).toMatchObject({ code: "SSH_HOST_CHANGED" });
  expect(onlySandbox().state).toBe("archived");
  expect(onlySandbox().ssh).toBeUndefined();
  const row = app.server.db
    .select()
    .from(project)
    .where(eq(project.id, created.id))
    .get();
  expect(row?.state).toBe("stopped");
});

test("deleting the project deletes its VM and its machine; the API key is never logged", async () => {
  const { created, at, post } = await boatProject();
  const started = await post("/start");
  // Its answer in the failure message: the logs below come from this start.
  expect(`${started.status} ${await started.text()}`).toMatch(/^200 /);

  const response = await app.server.browser.get(at, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirm: "kumo-web" }),
  });

  expect(response.status).toBe(204);
  expect(app.fake.sandboxes.size).toBe(0);
  expect(machineOf(created.machineId)).toBeUndefined();
  // The key check below is only worth something if the start was logged.
  expect(app.logs.join("")).toContain("Project started");
  expect(app.logs.join("")).not.toContain(boatApiKey);
});
