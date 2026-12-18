import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defaultLocale,
  dockerStatusSchema,
  machinesSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { machine } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { instanceAdminId } from "../machines/admin.ts";
import { ensureLocalMachine } from "../machines/local-machine.ts";
import {
  startTestSshServer,
  type TestSshServer,
} from "../machines/ssh-testing.ts";
import { personWithItem } from "../safe/testing-items.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;

/** The SSH key, as the administrator keeps it in the workspace's vault. */
function adminItem(workspaceId: string, key: string): string {
  return personWithItem(
    { db: server.db, crypto: server.vault },
    {
      workspaceId,
      userId: instanceAdminId(server.db) ?? "",
      name: "deploy",
      fields: { kind: "secret", genre: "ssh", value: key },
    },
  );
}

beforeEach(async () => {
  server = await createSignedInApp();
  ensureLocalMachine(
    server.db,
    translate(defaultLocale, "machines:local.name"),
  );
});

afterEach(async () => {
  await server.cleanup();
});

test("the first account lists the machines, starting with Ce serveur", async () => {
  const response = await server.browser.get("/api/instance/machines");
  expect(response.status).toBe(200);

  const { machines } = machinesSchema.parse(await response.json());
  expect(machines).toMatchObject([
    {
      id: "local",
      name: "Ce serveur",
      kind: "local",
      state: "offline",
      reservedMemoryBytes: 2_147_483_648,
    },
  ]);
});

test("on the Mac app, the linked Mac is named as the computer this server runs on", async () => {
  const dir = await mkdtemp(join(tmpdir(), "felis-host-"));
  const linkFile = join(dir, "link.json");
  const app = await createSignedInApp({ hostLinkFile: linkFile });
  const read = async () =>
    machinesSchema.parse(
      await (await app.browser.get("/api/instance/machines")).json(),
    ).hostDeviceId;
  try {
    expect(await read()).toBeNull();
    const now = new Date();
    app.db
      .insert(machine)
      .values({
        id: "mac-1",
        name: "Teos-MacBook-Air",
        kind: "device",
        state: "online",
        updatedAt: now,
        createdAt: now,
      })
      .run();
    const link = { origin: "http://localhost:1", machineId: "mac-1" };
    await writeFile(linkFile, JSON.stringify(link));
    expect(await read()).toBe("mac-1");
    await writeFile(linkFile, JSON.stringify({ ...link, machineId: "gone" }));
    expect(await read()).toBeNull();
  } finally {
    await app.cleanup();
    await rm(dir, { recursive: true, force: true });
  }
});

test("anyone signed in learns whether Docker answers on this server", async () => {
  const read = async () =>
    dockerStatusSchema.parse(
      await (await server.browser.get("/api/instance/docker")).json(),
    );
  expect(await read()).toEqual({ available: false });
  server.db
    .update(machine)
    .set({ state: "online" })
    .where(eq(machine.id, "local"))
    .run();
  expect(await read()).toEqual({ available: true });
});

test("another account is refused", async () => {
  const other = await server.signInSecondAccount();

  const response = await other.get("/api/instance/machines");

  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({
    code: "INSTANCE_ADMIN_ONLY",
  });

  const probed = await other.post("/api/instance/machines/ssh/probe", {
    workspaceId: "some-workspace",
    host: "example.test",
    username: "deploy",
    keyRef: "{{vault:deploy}}",
  });
  expect(probed.status).toBe(403);
  expect(await probed.json()).toMatchObject({ code: "INSTANCE_ADMIN_ONLY" });

  const removed = await other.get("/api/instance/machines/local", {
    method: "DELETE",
  });
  expect(removed.status).toBe(403);
  expect(await removed.json()).toMatchObject({ code: "INSTANCE_ADMIN_ONLY" });
});

test("Ce serveur is never deleted", async () => {
  const response = await server.browser.get("/api/instance/machines/local", {
    method: "DELETE",
  });

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "MACHINE_LOCAL" });
  const { machines } = machinesSchema.parse(
    await (await server.browser.get("/api/instance/machines")).json(),
  );
  expect(machines.map((entry) => entry.id)).toEqual(["local"]);
});

/** A workspace whose vault can hold a key. */
async function newWorkspace() {
  const answer = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  return workspaceSchema.parse(await answer.json());
}

type SshBody = {
  workspaceId: string;
  host: string;
  port: number;
  username: string;
  keyRef: string;
};

/** Records the machine as the admin, then checks the list: the key is never returned. */
async function recordSsh(target: SshBody, ssh: TestSshServer) {
  const created = await server.browser.post("/api/instance/machines/ssh", {
    ...target,
    name: "Build",
    fingerprint: ssh.fingerprint,
  });
  expect(created.status).toBe(201);
  const { machine } = (await created.json()) as { machine: unknown };
  expect(machine).toMatchObject({
    name: "Build",
    kind: "ssh",
    state: "online",
    host: "127.0.0.1",
    port: ssh.port,
    username: "dev",
    hostKeyFingerprint: ssh.fingerprint,
    workspaceId: target.workspaceId,
  });
  expect(machine).not.toHaveProperty("keyRef");

  const { machines } = machinesSchema.parse(
    await (await server.browser.get("/api/instance/machines")).json(),
  );
  expect(machines.find((entry) => entry.kind === "ssh")).toMatchObject({
    name: "Build",
    hostKeyFingerprint: ssh.fingerprint,
    workspaceId: target.workspaceId,
  });
}

test("the admin probes then records an SSH server, without its key", async () => {
  const ssh = await startTestSshServer();
  try {
    const workspace = await newWorkspace();
    const target: SshBody = {
      workspaceId: workspace.id,
      host: "127.0.0.1",
      port: ssh.port,
      username: "dev",
      keyRef: adminItem(workspace.id, ssh.clientKey),
    };

    const probe = await server.browser.post(
      "/api/instance/machines/ssh/probe",
      target,
    );
    expect(probe.status).toBe(200);
    expect(await probe.json()).toEqual({
      fingerprint: ssh.fingerprint,
      os: "Ubuntu 24.04.1 LTS",
      arch: "x86_64",
      docker: "27.3.1",
    });

    const refused = await server.browser.post("/api/instance/machines/ssh", {
      ...target,
      name: "Build",
      fingerprint: `SHA256:${"A".repeat(43)}`,
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "SSH_HOST_CHANGED" });

    await recordSsh(target, ssh);

    const { machines } = machinesSchema.parse(
      await (await server.browser.get("/api/instance/machines")).json(),
    );
    const id = machines.find((entry) => entry.kind === "ssh")?.id ?? "";
    const removed = await server.browser.get(`/api/instance/machines/${id}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(204);
    const after = machinesSchema.parse(
      await (await server.browser.get("/api/instance/machines")).json(),
    );
    expect(after.machines.map((entry) => entry.id)).toEqual(["local"]);
  } finally {
    await ssh.close();
  }
});
