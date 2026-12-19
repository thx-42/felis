import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentFileSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, onTestFinished } from "vitest";
import { writeAgentFile } from "../../agents/agent-store.ts";
import { agent, channel, gatewayChat, provider } from "../../db/schema.ts";
import {
  addRun,
  createScene,
  fr,
  lastSent,
  send,
  startedChat,
  testOrigin,
} from "../testing.ts";

async function commandScene() {
  const scene = await createScene();
  const { db } = scene;
  const directory = await mkdtemp(join(tmpdir(), "felis-commands-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  for (const { id, handle } of db.select().from(agent).all()) {
    const filePath = join(directory, `${handle}.md`);
    db.update(agent).set({ filePath }).where(eq(agent.id, id)).run();
    await writeAgentFile(
      filePath,
      agentFileSchema.parse({
        header: {
          handle,
          name: handle,
          provider: "deepseek",
          model: handle === "moka" ? "deepseek-chat" : "deepseek-reasoner",
          description: "",
          appearance: { hue: 240, pattern: "solid" },
        },
        body: "Private instructions",
      }),
    );
  }
  return scene;
}

export async function limitsCase(): Promise<void> {
  const s = await createScene();
  const { connection } = await startedChat(s);
  s.db
    .insert(provider)
    .values(
      ["Alpha", "Beta"].map((name) => ({
        id: name,
        name,
        preset: "claude",
        workspaceId: s.ids.ws,
        baseUrl: "https://example.test",
        monthlyTokenCap: name === "Alpha" ? 100 : null,
      })),
    )
    .run();
  await send(s, connection.id, { bodyText: "/limits@felis" });
  expect(lastSent(s)).toContain("Alpha");
  expect(lastSent(s)).toContain("0 %");
  expect(lastSent(s)).toContain("Beta");
  expect(lastSent(s)).toContain(fr("gateway:commands.noQuota"));
  await send(s, connection.id, {
    externalChatId: "group",
    isGroup: true,
    mentionedBot: true,
    bodyText: "/limits",
  });
  expect(lastSent(s)).toBe(fr("gateway:commands.privateLimits"));
  expect(s.calls.respond).toHaveLength(1);
}

export async function commandsInfoCase(): Promise<void> {
  const s = await commandScene();
  const { connection, chat } = await startedChat(s);
  expect(s.calls.respond).toHaveLength(1);
  s.fake.sent.length = 0;
  await send(s, connection.id, { bodyText: "/help" });
  expect(
    lastSent(s)
      ?.split("\n")
      .map((line) => line.split(" ")[0]),
  ).toEqual([
    "/new",
    "/sessions",
    "/resume",
    "/stop",
    "/agent",
    "/status",
    "/limits",
    "/help",
  ]);
  await send(s, connection.id, { bodyText: "/agent" });
  expect(lastSent(s)).toBe(fr("gateway:commands.agentUsage"));
  await send(s, connection.id, { bodyText: "/status" });
  const url = `${testOrigin}/w/${s.ids.ws}/t/${chat.threadId}`;
  expect(lastSent(s)).toBe(
    fr("gateway:commands.status", {
      agent: "moka",
      model: "deepseek-chat",
      state: fr("gateway:commands.state.idle"),
      url,
    }),
  );
  await send(s, connection.id, { bodyText: "/agent nox" });
  expect(lastSent(s)).toBe(
    fr("gateway:commands.agentSwitched", {
      agent: "nox",
      model: "deepseek-reasoner",
    }),
  );
  const switched = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.id, chat.id))
    .get();
  expect(switched?.overrideAgentMemberId).toBe(s.ids.noxMemberId);
  const principal = s.db
    .select()
    .from(channel)
    .where(eq(channel.id, chat.channelId))
    .get()?.principalAgentMemberId;
  expect(principal).toBe(s.ids.mokaMemberId);
  await send(s, connection.id, { bodyText: "/agent ghost" });
  expect(lastSent(s)).toBe(
    fr("gateway:commands.agentNotFound", { handle: "ghost" }),
  );
  await send(s, connection.id, { bodyText: "/stop" });
  expect(lastSent(s)).toBe(fr("gateway:commands.nothingRunning"));
}

export async function commandsThreadCase(): Promise<void> {
  const s = await commandScene();
  const { connection, chat } = await startedChat(s);
  await send(s, connection.id, { bodyText: "/agent @nox" });
  await send(s, connection.id, { bodyText: "/new" });
  const moved = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.id, chat.id))
    .get();
  expect(moved?.threadId).not.toBe(chat.threadId);
  if (!moved) throw new Error("chat missing");
  const url = `${testOrigin}/w/${s.ids.ws}/t/${moved.threadId}`;
  expect(lastSent(s)).toBe(
    fr("gateway:commands.newCreated", {
      agent: "nox",
      model: "deepseek-reasoner",
      url,
    }),
  );
  addRun(s, { id: "r-stop", threadId: moved.threadId });
  await send(s, connection.id, { bodyText: "/status@felis" });
  expect(lastSent(s)).toBe(
    fr("gateway:commands.status", {
      agent: "moka",
      model: "m",
      state: fr("gateway:commands.state.waiting"),
      url,
    }),
  );
  await send(s, connection.id, { bodyText: "/stop" });
  expect(lastSent(s)).toBe(fr("gateway:commands.stopped"));
  expect(s.calls.stopped).toEqual([moved.threadId]);
}
