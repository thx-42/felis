import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { gatewayConnection } from "../../db/schema.ts";
import {
  addTelegram,
  caught,
  createScene,
  overview,
  pair,
} from "../testing.ts";

export async function betaLimitSecretsCase(): Promise<void> {
  const s = await createScene();
  const create = (index: number) =>
    s.service.createConnection(s.ids.ws, s.ids.leaUserId, {
      network: "whatsapp",
      mode: "agent",
      name: `Agent ${index}`,
      agentMemberId: s.ids.mokaMemberId,
      secrets: { apiKey: `secret-${index}` },
    });
  const first = create(1);
  expect(first).toMatchObject({
    mode: "agent",
    status: "beta_pending",
    groupPolicy: "never",
    ownerMemberId: s.ids.leaMemberId,
    hasSecret: true,
  });
  const row = s.db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, first.id))
    .get();
  const ref = row?.secretRefsJson.apiKey ?? "";
  expect(ref).toMatch(/^\{\{vault:gateway-whatsapp-[a-z0-9]+-apikey\}\}$/);
  expect(row?.secretRefsJson.apiKey).not.toContain("secret-1");
  expect(s.vault.resolve(s.ids.ws, ref)).toBe("secret-1");
  for (let index = 2; index <= 5; index += 1) create(index);
  expect(caught(() => create(6))).toMatchObject({
    code: "LIMIT_REACHED",
    key: "gateway:errors.whatsappAgentLimit",
  });
  expect(overview(s, s.ids.leaUserId).connections).toHaveLength(5);
  expect(overview(s, s.ids.ownerUserId).connections).toEqual([]);
}

export async function betaVisibilityCase(): Promise<void> {
  const s = await createScene();
  const personal = s.service.createConnection(s.ids.ws, s.ids.leaUserId, {
    network: "whatsapp",
    mode: "agent",
    name: "Mon agent",
    agentMemberId: s.ids.mokaMemberId,
  });
  expect(overview(s, s.ids.ownerUserId).connections).toEqual([]);
  pair(s, personal.id, s.ids.leaUserId, "ext-lea");
  s.service.setPreference(s.ids.ws, s.ids.leaUserId, personal.id);
  expect(overview(s, s.ids.leaUserId).notifyConnectionId).toBe(personal.id);
  s.service.updateConnection(s.ids.ws, s.ids.leaUserId, personal.id, {
    groupPolicy: "all",
  });
  const afterUpdate = overview(s, s.ids.leaUserId).connections.find(
    (one) => one.id === personal.id,
  );
  expect(afterUpdate?.groupPolicy).toBe("never");
  const shared = addTelegram(s);
  pair(s, shared.id, s.ids.ownerUserId);
  expect(
    overview(s, s.ids.leaUserId).connections.map((one) => one.id),
  ).toContain(shared.id);
  expect(
    overview(s, s.ids.ownerUserId).connections.map((one) => one.id),
  ).toEqual([shared.id]);
  s.service.updateConnection(s.ids.ws, s.ids.ownerUserId, shared.id, {
    paused: true,
  });
  expect(overview(s, s.ids.leaUserId).connections).toHaveLength(1);
  expect(overview(s, s.ids.ownerUserId).connections).toHaveLength(1);
  expect(
    caught(() =>
      s.service.createConnection(s.ids.ws, s.ids.leaUserId, {
        network: "telegram",
        name: "Nope",
        agentMemberId: s.ids.mokaMemberId,
      }),
    ),
  ).toMatchObject({ code: "FORBIDDEN", key: "gateway:errors.forbidden" });
}
