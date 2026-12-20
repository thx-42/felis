// People without a felis account: added by code, reached by any messaging app,
// made an account later (D-296).
import {
  gatewayConnectionSchema,
  memberClaimPreviewSchema,
  personCodeSchema,
  sidebarSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member, memberCode, message, run } from "../db/schema.ts";
import type { GatewayService } from "../gateway/types.ts";
import { createJob } from "../runs/job.ts";
import { memberHandles } from "../runs/member-handles.ts";
import {
  addMember,
  createGatewayApp,
  type TestServer,
  workspaceWithAgent,
} from "./gateway-testing.ts";

let server: TestServer;
let gateway: GatewayService;
afterEach(() => server?.cleanup());

async function scene() {
  const built = await createGatewayApp();
  server = built.server;
  gateway = built.gateway;
  const { ws, agentMemberId } = await workspaceWithAgent(server);
  const connect = async (network: "telegram" | "whatsapp") =>
    gatewayConnectionSchema.parse(
      await (
        await server.browser.post(`/api/workspaces/${ws}/gateway/connections`, {
          network,
          name: network,
          agentMemberId,
          ...(network === "telegram" && {
            config: { botUsername: "felis_bot" },
            secrets: { botToken: "123:secret" },
          }),
        })
      ).json(),
    );
  const telegram = await connect("telegram");
  const whatsapp = await connect("whatsapp");
  const fake = built.fakes.get(telegram.id);
  if (!fake) throw new Error("the adapter was never started");
  return { ws, telegram, whatsapp, fake, agentMemberId };
}

async function addJosette(ws: string) {
  const response = await server.browser.post(`/api/workspaces/${ws}/people`, {
    name: "Josette",
    roleId: null,
  });
  expect(response.status).toBe(201);
  return personCodeSchema.parse(await response.json());
}

const inbound = (externalUserId: string, bodyText: string) => ({
  externalMessageId: `m-${Math.random()}`,
  externalChatId: `chat-${externalUserId}`,
  externalUserId,
  externalLabel: "Josette",
  bodyText,
});

test("a person added with a code talks from Telegram, then WhatsApp, as one member", async () => {
  const { ws, telegram, whatsapp, fake, agentMemberId } = await scene();
  const added = await addJosette(ws);
  expect(added.reach.map((one) => one.network).sort()).toEqual([
    "telegram",
    "whatsapp",
  ]);
  await gateway.handleInbound(telegram.id, inbound("tg-jo", added.code));
  expect(fake.sent.at(-1)?.bodyText).toContain("Josette");
  expect(
    gateway.tryConsumePairing(telegram.id, "tg-other", "X", added.code).status,
  ).toBe("none");

  const again = personCodeSchema.parse(
    await (
      await server.browser.post(
        `/api/workspaces/${ws}/people/${added.memberId}/code`,
        {},
      )
    ).json(),
  );
  expect(
    gateway.tryConsumePairing(whatsapp.id, "wa-jo", "Josette", again.code),
  ).toEqual({ status: "linked", memberId: added.memberId });

  await gateway.handleInbound(telegram.id, inbound("tg-jo", "Bonjour Moka"));
  const said = server.db
    .select()
    .from(message)
    .where(eq(message.authorMemberId, added.memberId))
    .all();
  expect(said.map((one) => one.bodyMd)).toEqual(["Bonjour Moka"]);
  // The agent reads her messages under her name, as a human.
  expect(memberHandles(server.db, ws).get(added.memberId)).toEqual({
    handle: "Josette",
    kind: "humain",
  });
  // The run that answers her is hers, though she has no account.
  const job = createJob(server.db, said[0]?.threadId ?? "", agentMemberId);
  expect(
    server.db.select().from(run).where(eq(run.id, job.runId)).get(),
  ).toMatchObject({ requesterMemberId: added.memberId, requesterUserId: null });

  const sidebar = sidebarSchema.parse(
    await (await server.browser.get(`/api/workspaces/${ws}/sidebar`)).json(),
  );
  expect(
    sidebar.members.find((one) => one.id === added.memberId),
  ).toMatchObject({ displayName: "Josette", handle: "", noAccount: true });
  expect(
    sidebar.members.find((one) => one.id === added.memberId)?.networks?.sort(),
  ).toEqual(["telegram", "whatsapp"]);
});

test("mentions name the linked member, never the name chosen on the messaging app", async () => {
  const { ws, telegram } = await scene();
  const added = await addJosette(ws);
  gateway.tryConsumePairing(telegram.id, "tg-jo", "Josette", added.code);
  await gateway.handleInbound(telegram.id, {
    ...inbound("tg-jo", "<@BOT> c’est moi <@tg-jo>, pas <@tg-admin>"),
    isGroup: false,
    botExternalId: "BOT",
  });
  const said = server.db
    .select({ body: message.bodyMd })
    .from(message)
    .where(eq(message.authorMemberId, added.memberId))
    .get();
  expect(said?.body).toBe(
    "@moka c’est moi @Josette, pas @(personne non reliée à felis)",
  );
});

test("an expired code is refused, and only an admin adds people", async () => {
  const { ws, telegram } = await scene();
  const added = await addJosette(ws);
  server.db
    .update(memberCode)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .run();
  expect(
    gateway.tryConsumePairing(telegram.id, "tg-jo", "Josette", added.code)
      .status,
  ).toBe("expired");
  const lea = await addMember(server, ws);
  const refused = await lea.post(`/api/workspaces/${ws}/people`, {
    name: "Paul",
    roleId: null,
  });
  expect(refused.status).toBe(403);
});

test("a person makes their account from the code the agent gives them", async () => {
  const { ws, telegram, fake } = await scene();
  const added = await addJosette(ws);
  gateway.tryConsumePairing(telegram.id, "tg-jo", "Josette", added.code);
  await gateway.handleInbound(telegram.id, inbound("tg-jo", "mon compte"));
  const code = /\b(\d{6})\b/.exec(fake.sent.at(-1)?.bodyText ?? "")?.[1] ?? "";
  expect(code).toMatch(/^\d{6}$/);

  // Teo is already a member here: his account cannot also become Josette.
  const mine = await server.browser.post("/api/member-claims", { code });
  expect(mine.status).toBe(409);

  const lea = await server.signInSecondAccount();
  const preview = memberClaimPreviewSchema.parse(
    await (await lea.post("/api/member-claims/preview", { code })).json(),
  );
  expect(preview).toMatchObject({ name: "Josette", networks: ["telegram"] });
  expect((await lea.post("/api/member-claims", { code })).status).toBe(200);
  const seat = server.db
    .select()
    .from(member)
    .where(eq(member.id, added.memberId))
    .get();
  expect(seat?.userId).toEqual(expect.any(String));
  expect(seat?.displayName).toBe("Josette");
  expect(gateway.resolveLinkedMember(telegram.id, "tg-jo")).toEqual({
    memberId: added.memberId,
    userId: seat?.userId,
  });
  expect((await lea.post("/api/member-claims", { code })).status).toBe(404);
});

test("a member needs an account, an agent or a name", async () => {
  const { ws } = await scene();
  expect(() =>
    server.db
      .insert(member)
      .values({ id: "nobody", workspaceId: ws, role: "member" })
      .run(),
  ).toThrow(/CHECK constraint/);
});
