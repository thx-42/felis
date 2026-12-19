import {
  gatewayConnectionSchema,
  gatewayOverviewSchema,
  gatewayPairingSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, onTestFinished, test } from "vitest";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import {
  agent,
  gatewayChat,
  gatewayGuest,
  gatewayLink,
  provider,
} from "../db/schema.ts";
import { fr, message } from "../gateway/testing.ts";
import { jsonModel } from "../runs/testing.ts";
import {
  addMember,
  createGatewayApp,
  send,
  workspaceWithAgent,
} from "./gateway-testing.ts";

async function scene() {
  const { model, calls } = jsonModel("Hello");
  const { server, gateway, fakes } = await createGatewayApp({
    modelFactory: () => model,
  });
  onTestFinished(() => server.cleanup());
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const file = server.db
    .select()
    .from(agent)
    .where(eq(agent.handle, "moka"))
    .get()?.filePath;
  if (!file) throw new Error("Missing agent file");
  await writeAgentFile(file, {
    ...(await readAgentFile(file)),
    body: "Private instructions marker",
  });
  const base = `/api/workspaces/${ws}/gateway`;
  const created = await server.browser.post(`${base}/connections`, {
    network: "telegram",
    agentMemberId,
  });
  const { id } = gatewayConnectionSchema.parse(await created.json());
  const path = `${base}/connections/${id}/guests`;
  const invite = async () =>
    gatewayPairingSchema.parse(
      await (await server.browser.post(path, {})).json(),
    ).code;
  const say = async (user: string, bodyText: string, isGroup = false) => {
    await gateway.handleInbound(
      id,
      message({
        externalChatId: user,
        externalUserId: user,
        externalLabel: user,
        bodyText,
        isGroup,
      }),
    );
    return fakes.get(id)?.sent.at(-1)?.bodyText;
  };
  return { server, ws, base, id, path, invite, say, calls, db: server.db };
}

test("a guest code grants only private text, never a workspace membership or tools", async () => {
  const { server, ws, base, path, invite, say, calls, db } = await scene();
  const lea = await addMember(server, ws);
  expect((await lea.post(path, {})).status).toBe(403);
  const code = await invite();
  expect(db.select().from(gatewayGuest).get()?.codeHash).not.toBe(code);
  expect(await say("Alice", code, true)).toBeUndefined();
  expect(await say("Alice", code)).toBe(fr("gateway:guest.welcome"));
  expect(await say("Bob", code)).toBe(fr("gateway:guest.invalid"));
  await say("Alice", "/agent nox");
  await say("Alice", "/limits");
  expect(calls).toHaveLength(0);
  expect(await say("Alice", "hello alice")).toContain("Hello");
  expect(calls[0]?.tools ?? []).toHaveLength(0);
  expect(JSON.stringify(calls[0]?.prompt)).not.toMatch(
    /Private instructions marker|sk-secret/,
  );
  expect(db.select().from(gatewayLink).all()).toEqual([]);
  expect(db.select().from(gatewayChat).all()).toEqual([]);
  const overview = async (browser: typeof lea) =>
    gatewayOverviewSchema.parse(await (await browser.get(base)).json())
      .connections[0];
  expect((await overview(lea))?.guests).toBeUndefined();
  const guest = (await overview(server.browser))?.guests?.[0];
  expect(guest?.externalLabel).toBe("Alice");
  const url = `${path}/${guest?.id}`;
  expect((await send(lea, url, "DELETE")).status).toBe(403);
  expect((await send(server.browser, url, "DELETE")).status).toBe(200);
  expect(await say("Alice", "again")).toBe(fr("gateway:guest.link"));
  expect(calls).toHaveLength(1);
});

test("guest history is separate and the workspace budget applies", async () => {
  const { invite, say, calls, db } = await scene();
  const first = await invite();
  const second = await invite();
  await say("Alice", first);
  await say("Alice", "Alice history");
  await say("Bob", second);
  await say("Bob", "Bob history");
  expect(JSON.stringify(calls[1]?.prompt)).not.toContain("Alice history");
  await say("Alice", "next");
  expect(JSON.stringify(calls[2]?.prompt)).toContain("Alice history");
  await say("Alice", "/new");
  await say("Alice", "new");
  expect(JSON.stringify(calls[3]?.prompt)).not.toContain("Alice history");
  db.update(provider).set({ monthlyTokenCap: 1 }).run();
  expect(await say("Bob", "more")).toBe(fr("gateway:guest.failed"));
  expect(calls).toHaveLength(4);
});

test("expiry and replacing a bot invalidate guest access", async () => {
  const { invite, say, db, path, server, calls } = await scene();
  const code = await invite();
  db.update(gatewayGuest)
    .set({ expiresAt: new Date(0) })
    .run();
  expect(await say("Alice", code)).toBe(fr("gateway:guest.invalid"));
  await say("Alice", await invite());
  await send(server.browser, path.slice(0, -7), "PATCH", {
    secrets: { botToken: "replacement" },
  });
  expect(await say("Alice", "hello")).toBe(fr("gateway:guest.link"));
  expect(calls).toHaveLength(0);
});

test("an unlinked member returning as a guest receives no traffic from the old DM", async () => {
  const { server, base, id, invite, say, db } = await scene();
  const endpoint = `${base}/connections/${id}`;
  const personal = gatewayPairingSchema.parse(
    await (await server.browser.post(`${endpoint}/pair`, {})).json(),
  );
  await say("Alice", personal.code);
  const link = db.select().from(gatewayLink).get();
  expect(db.select().from(gatewayChat).get()).toBeDefined();
  expect(
    (
      await send(
        server.browser,
        `${endpoint}/links/${link?.memberId}`,
        "DELETE",
      )
    ).status,
  ).toBe(200);
  expect(await say("Alice", await invite())).toBe(fr("gateway:guest.welcome"));
  expect(db.select().from(gatewayChat).get()).toBeUndefined();
});

test("invitations refuse subscription providers and non-managers", async () => {
  const { server, path, db, ws } = await scene();
  const lea = await addMember(server, ws);
  expect((await lea.post(path, {})).status).toBe(403);
  db.update(provider).set({ preset: "chatgpt", apiKeyRef: null }).run();
  expect((await server.browser.post(path, {})).status).toBe(400);
  expect(db.select().from(gatewayGuest).all()).toEqual([]);
});
