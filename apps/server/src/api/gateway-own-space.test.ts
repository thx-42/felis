import {
  gatewayConnectionSchema,
  gatewayOverviewSchema,
  workspaceSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { newId } from "../db/id.ts";
import { member, provider } from "../db/schema.ts";
import { createGatewayApp, type TestServer } from "./gateway-testing.ts";

let server: TestServer;

afterEach(() => server?.cleanup());

test("one's own space connects a messaging app to a personal agent", async () => {
  ({ server } = await createGatewayApp());
  const opened = await server.browser.post("/api/me/space", {});
  const space = workspaceSchema.parse(await opened.json()).id;
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId: space,
      preset: "deepseek",
      name: "deepseek",
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(space, "key", "sk-secret"),
    })
    .run();
  const born = await server.browser.post(
    `/api/workspaces/${space}/agents/birth`,
    { personal: true, provider: "deepseek", model: "deepseek-chat" },
  );
  expect(born.status).toBe(201);
  const { agentId } = (await born.json()) as { agentId: string };
  const agentMemberId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";
  const base = `/api/workspaces/${space}/gateway`;
  const overview = gatewayOverviewSchema.parse(
    await (await server.browser.get(base)).json(),
  );
  expect(overview.canManage).toBe(true);
  const created = await server.browser.post(`${base}/connections`, {
    network: "telegram",
    name: "Perso",
    agentMemberId,
    secrets: { botToken: "123:secret" },
  });
  expect(created.status).toBe(201);
  expect(gatewayConnectionSchema.parse(await created.json())).toMatchObject({
    name: "Perso",
    agentMemberId,
  });
});
