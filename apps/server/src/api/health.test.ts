import { healthReportSchema, workspaceSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { gatewayConnection, sensor } from "../db/schema.ts";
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
