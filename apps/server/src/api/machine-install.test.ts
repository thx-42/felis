import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installResultSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import pino from "pino";
import { afterEach, beforeEach, expect, test } from "vitest";
import { machine, workspace } from "../db/schema.ts";
import { instanceAdminId } from "../machines/admin.ts";
import {
  createMachineLinks,
  type MachineLinks,
} from "../machines/machine-links.ts";
import {
  startTestSshServer,
  type TestSshServer,
} from "../machines/ssh-testing.ts";
import { personWithItem } from "../safe/testing-items.ts";
import type { MachineInstallDeps } from "./machines.ts";
import { createSignedInApp } from "./testing.ts";

const logger = pino({ level: "silent" });
let server: Awaited<ReturnType<typeof createSignedInApp>>;
let ssh: TestSshServer;
let bundleDir: string;
let deps: MachineInstallDeps;
let links: MachineLinks;
let ensured: string[];

/** The SSH key, as the administrator keeps it in the workspace's vault. */
function adminItem(workspaceId: string, key: string, name = "deploy"): string {
  return personWithItem(
    { db: server.db, crypto: server.vault },
    {
      workspaceId,
      userId: instanceAdminId(server.db) ?? "",
      name,
      fields: { kind: "secret", genre: "ssh", value: key },
    },
  );
}

beforeEach(async () => {
  ssh = await startTestSshServer();
  bundleDir = await mkdtemp(join(tmpdir(), "felis-bundle-"));
  const bundlePath = join(bundleDir, "felis-node.mjs");
  await writeFile(bundlePath, "console.log('felis-node');\n");
  deps = { bundlePath };
  ensured = [];
  server = await createSignedInApp({ machineInstall: deps });
  links = createMachineLinks({
    db: server.db,
    localToken: "local-test-token",
    logger,
  });
  deps.links = links;
  deps.tunnels = { ensure: (machineId) => ensured.push(machineId) };
  server.db
    .insert(workspace)
    .values({
      id: "ws",
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
  const keyRef = adminItem("ws", ssh.clientKey);
  const now = new Date();
  server.db
    .insert(machine)
    .values({
      id: "build",
      name: "Build",
      kind: "ssh",
      state: "online",
      host: "127.0.0.1",
      port: ssh.port,
      username: "dev",
      keyRef,
      workspaceId: "ws",
      hostKeyFingerprint: ssh.fingerprint,
      updatedAt: now,
      createdAt: now,
    })
    .run();
});

afterEach(async () => {
  await server.cleanup();
  await ssh.close();
  await rm(bundleDir, { recursive: true, force: true });
});

test("the admin installs felis-node and its token is recognised", async () => {
  const response = await server.browser.post(
    "/api/instance/machines/build/install",
    {},
  );

  expect(response.status).toBe(200);
  const { steps } = installResultSchema.parse(await response.json());
  expect(
    steps.filter((step) => step.state === "done").map((step) => step.key),
  ).toEqual(["system", "linger", "docker", "node", "upload", "service"]);
  const token = ssh.files.get("/home/dev/.felis-node/token")?.data.toString();
  expect(token).toBeDefined();
  expect(links.machineOfToken(token ?? "")).toBe("build");
  expect(ensured).toEqual(["build"]);
  expect(
    server.db
      .select({ hash: machine.spawnerTokenHash })
      .from(machine)
      .where(eq(machine.id, "build"))
      .get()?.hash,
  ).not.toBeNull();
});

test("a failed step comes back in the report, with the command to run", async () => {
  await ssh.close();
  ssh = await startTestSshServer({ linger: false });
  const keyRef = adminItem("ws", ssh.clientKey, "deploy-linger");
  server.db
    .update(machine)
    .set({ port: ssh.port, hostKeyFingerprint: ssh.fingerprint, keyRef })
    .where(eq(machine.id, "build"))
    .run();

  const response = await server.browser.post(
    "/api/instance/machines/build/install",
    {},
  );

  expect(response.status).toBe(200);
  const { steps } = installResultSchema.parse(await response.json());
  expect(steps.at(-1)).toMatchObject({ key: "linger", state: "failed" });
  expect(steps.at(-1)?.detail).toMatch(/^sudo loginctl enable-linger /);
  expect(ensured).toEqual([]);
  expect(
    server.db
      .select({ hash: machine.spawnerTokenHash })
      .from(machine)
      .where(eq(machine.id, "build"))
      .get()?.hash,
  ).toBeNull();
});

test("a missing bundle is a 503 that says how to build it", async () => {
  deps.bundlePath = join(bundleDir, "missing.mjs");

  const response = await server.browser.post(
    "/api/instance/machines/build/install",
    {},
  );

  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    code: "NODE_BUNDLE_MISSING",
  });
});

test("an unknown SSH machine is not found", async () => {
  const response = await server.browser.post(
    "/api/instance/machines/unknown/install",
    {},
  );

  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "MACHINE_NOT_FOUND" });
});

test("another account cannot install", async () => {
  const other = await server.signInSecondAccount();

  const response = await other.post("/api/instance/machines/build/install", {});

  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({ code: "INSTANCE_ADMIN_ONLY" });
});
