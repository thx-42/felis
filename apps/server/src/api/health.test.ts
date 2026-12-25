import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { healthReportSchema, workspaceSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { gatewayConnection, machine, sensor } from "../db/schema.ts";
import { addMember, workspaceWithAgent } from "./gateway-testing.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

async function adminReport(ws: string) {
  const response = await server.browser.get(`/api/workspaces/${ws}/health`);
  expect(response.status).toBe(200);
  const text = await response.text();
  return { text, report: healthReportSchema.parse(JSON.parse(text)) };
}

test("an admin sees a gateway error with masked facts and a failed sensor", async () => {
  server = await createSignedInApp();
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const at = new Date("2026-12-18T10:00:00Z");
  const connectionId = newId();
  server.db
    .insert(gatewayConnection)
    .values({
      id: connectionId,
      workspaceId: ws,
      network: "telegram",
      name: "Maison",
      accountLabel: "abc12345",
      agentMemberId,
      status: "error",
      lastError: "invalid token=abc",
      createdAt: at,
      updatedAt: at,
    })
    .run();
  const sensorId = newId();
  server.db
    .insert(sensor)
    .values({
      id: sensorId,
      workspaceId: ws,
      name: "Boîte",
      config: { kind: "webhook", secret: "{{vault:secret}}" },
      error: "IMAP_UNREACHABLE",
      checkedAt: at,
      createdAt: at,
    })
    .run();

  const { text, report } = await adminReport(ws);
  expect(text).not.toContain("token=abc");
  expect(report.items.find((i) => i.id === "instance:server")).toMatchObject({
    status: "ok",
  });
  expect(report.items.find((i) => i.id === "instance:database")).toMatchObject({
    status: "ok",
  });
  expect(report.items.find((i) => i.id === `gateway:${connectionId}`)).toEqual({
    id: `gateway:${connectionId}`,
    group: "gateway",
    kind: "telegram",
    name: "Maison",
    status: "err",
    code: "GATEWAY_ERROR",
    since: at.getTime(),
    facts: [
      { key: "network", value: "telegram" },
      { key: "account", value: "••••••45" },
      { key: "agent", value: "Moka" },
      { key: "linked", value: "0" },
    ],
    recent: [],
  });
  expect(report.items.find((i) => i.id === `sensor:${sensorId}`)).toEqual({
    id: `sensor:${sensorId}`,
    group: "sensors",
    kind: "webhook",
    name: "Boîte",
    status: "err",
    code: "IMAP_UNREACHABLE",
    since: at.getTime(),
    facts: [],
    recent: [],
  });
});

test("a connection that never started is not shown as working", async () => {
  server = await createSignedInApp();
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const add = (status: "disconnected" | "beta_pending" | "connected") => {
    const id = newId();
    const at = new Date();
    server.db
      .insert(gatewayConnection)
      .values({
        id,
        workspaceId: ws,
        network: "telegram",
        name: status,
        agentMemberId,
        status,
        createdAt: at,
        updatedAt: at,
      })
      .run();
  };
  add("disconnected");
  add("beta_pending");
  add("connected");
  const { report } = await adminReport(ws);
  const states = report.items
    .filter((item) => item.group === "gateway")
    .map((item) => [item.name, item.status, item.code]);
  expect(states).toHaveLength(3);
  expect(states).toEqual(
    expect.arrayContaining([
      ["disconnected", "warn", "GATEWAY_NOT_STARTED"],
      ["beta_pending", "off", "BETA_PENDING"],
      ["connected", "ok", null],
    ]),
  );
});

test("a plain member is refused", async () => {
  server = await createSignedInApp();
  const { ws } = await workspaceWithAgent(server);
  const lea = await addMember(server, ws);
  const refused = await lea.get(`/api/workspaces/${ws}/health`);
  expect(refused.status).toBe(403);
  expect(await refused.json()).toMatchObject({ code: "FORBIDDEN" });
});

test("a workspace manager who is not instance admin gets no instance group", async () => {
  server = await createSignedInApp();
  const lea = await server.signInSecondAccount();
  const created = await lea.post("/api/workspaces", {
    name: "Atelier",
    icon: "A",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  expect(created.status).toBe(201);
  const { id: ws } = workspaceSchema.parse(await created.json());
  const response = await lea.get(`/api/workspaces/${ws}/health`);
  expect(response.status).toBe(200);
  const report = healthReportSchema.parse(await response.json());
  expect(report.items.some((item) => item.group === "instance")).toBe(false);
});

test("on the Mac app, this server's Docker and the Mac are one line that warns when Docker stops", async () => {
  const dir = await mkdtemp(join(tmpdir(), "felis-host-"));
  const linkFile = join(dir, "link.json");
  await writeFile(linkFile, JSON.stringify({ machineId: "mac-1" }));
  server = await createSignedInApp({ hostLinkFile: linkFile });
  try {
    const { ws } = await workspaceWithAgent(server);
    const at = new Date("2026-12-18T10:00:00Z");
    const row = { updatedAt: at, createdAt: at };
    server.db
      .insert(machine)
      .values([
        {
          id: "local",
          name: "Ce serveur",
          kind: "local",
          state: "offline",
          ...row,
        },
        {
          id: "mac-1",
          name: "Teos-MacBook-Air",
          kind: "device",
          state: "online",
          ...row,
        },
      ])
      .run();
    const { report } = await adminReport(ws);
    const machines = report.items.filter((item) => item.kind === "machine");
    expect(machines).toMatchObject([
      {
        id: "machine:mac-1",
        name: "Ce Mac",
        status: "warn",
        code: "DOCKER_OFFLINE",
      },
    ]);
    // Just started: its Docker is about to be linked again.
    server.db
      .update(machine)
      .set({ updatedAt: new Date() })
      .where(eq(machine.id, "local"))
      .run();
    const { report: early } = await adminReport(ws);
    expect(early.items.find((item) => item.kind === "machine")?.status).toBe(
      "ok",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
