import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, expect, onTestFinished, test } from "vitest";
import { folderComputers } from "../computers/testing.ts";
import { gatewayChat, gatewayConnection, message } from "../db/schema.ts";
import { addMemory, recalledIn } from "../memory/memory-store.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { sendComputerFile } from "./files.ts";
import {
  cleanupScenes,
  createScene,
  fr,
  lastSent,
  pair,
  send,
  startedChat,
} from "./testing.ts";

afterEach(cleanupScenes);

test("session numbers survive restarts and are scoped to one external chat", async () => {
  const s = await createScene();
  const { chat, connection } = await startedChat(s);
  const say = (bodyText: string, externalChatId = "chat-1") =>
    send(s, connection.id, { bodyText, externalChatId });
  await say("/new");
  await say("/sessions");
  expect(lastSent(s)).toContain("1 · Maison");
  expect(lastSent(s)).toMatch(/2 · .*✅/);
  await say("/resume 2", "other");
  expect(lastSent(s)).toBe(fr("gateway:commands.sessionMissing"));
  await s.service.stopAll();
  await s.service.startAll();
  await say("/resume 1");
  expect(
    s.db.select().from(gatewayChat).where(eq(gatewayChat.id, chat.id)).get()
      ?.threadId,
  ).toBe(chat.threadId);
  await say("Continuer");
  expect(
    s.db.select().from(message).where(eq(message.bodyMd, "Continuer")).get()
      ?.threadId,
  ).toBe(chat.threadId);
  await say("/resume 2x");
  expect(lastSent(s)).toBe(fr("gateway:commands.sessionMissing"));
});

test("a connection follows its assigned agent without a custom name", async () => {
  const { service, ids } = await createScene();
  const connection = service.createConnection(ids.ws, ids.ownerUserId, {
    network: "telegram",
    agentMemberId: ids.mokaMemberId,
  });
  expect(connection.name).toBe("moka");
  expect(
    service.updateConnection(ids.ws, ids.ownerUserId, connection.id, {
      agentMemberId: ids.noxMemberId,
    }).name,
  ).toBe("nox");
});

test.each([
  [{}, []],
  [{ announceStart: true }, ["online"]],
  [{ announceStop: true }, ["offline"]],
  [{ announceStart: true, announceStop: true }, ["offline", "online"]],
] as const)(
  "presence reaches private chats once per enabled transition: %j",
  async (config, events) => {
    const s = await createScene();
    const { connection } = await startedChat(s);
    await send(s, connection.id, {
      bodyText: "Hello",
      externalChatId: "group",
      isGroup: true,
      mentionedBot: true,
    });
    s.service.updateConnection(s.ids.ws, s.ids.ownerUserId, connection.id, {
      config,
    });
    s.fake.sent.length = 0;
    await s.service.stopAll();
    await s.service.stopAll();
    await s.service.startAll();
    await s.service.startAll();
    expect(s.fake.sent.map((m) => [m.externalChatId, m.bodyText])).toEqual(
      events.map((event) => [
        "chat-1",
        fr(`gateway:presence.${event}`, { name: "moka" }),
      ]),
    );
  },
);

test("a binary attachment follows the active chat and cannot target a previous session", async () => {
  const s = await createScene();
  const { chat, connection } = await startedChat(s);
  const job = {
    threadId: chat.threadId,
    workspaceId: s.ids.ws,
    agentMemberId: s.ids.mokaMemberId,
    runId: "files",
  };
  const file = {
    bytes: Buffer.from([0, 255, 1]),
    name: "report.bin",
    mimeType: "application/octet-stream",
  };
  const sent: string[] = [];
  s.fake.adapter.sendFile = async (target, attachment) => {
    expect(attachment.bytes.length).toBeGreaterThan(0);
    sent.push(target.externalChatId);
  };
  const dir = await mkdtemp(join(tmpdir(), "felis-send-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const computers = folderComputers(dir);
  await computers.writeFile(job.agentMemberId, {
    path: file.name,
    content: "",
  });
  await writeFile(join(dir, job.agentMemberId, file.name), file.bytes);
  const deps = {
    db: s.db,
    computers,
    registry: createSecretRegistry(),
    sendGatewayFile: s.service.sendFile,
  };
  const outcome = await sendComputerFile(deps, job, { path: file.name }, "fr");
  expect(outcome.failed).toBe(false);
  const inlineOutcome = await sendComputerFile(
    {
      db: s.db,
      registry: createSecretRegistry(),
      sendGatewayFile: s.service.sendFile,
    },
    job,
    { content: "bonjour", name: "note.txt" },
    "fr",
  );
  expect(inlineOutcome.failed).toBe(false);
  const privateOutcome = await sendComputerFile(
    {
      db: s.db,
      registry: createSecretRegistry(),
      sendGatewayFile: s.service.sendFile,
    },
    job,
    { url: "http://127.0.0.1/secret.jpg" },
    "fr",
  );
  expect(privateOutcome.failed).toBe(true);
  await send(s, connection.id, { bodyText: "/new" });
  await expect(s.service.sendFile(job, file)).rejects.toThrow();
  expect(sent).toEqual(["chat-1", "chat-1"]);
});

test("platform-only memories stay on their platform while general ones travel", async () => {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  s.db
    .update(gatewayConnection)
    .set({ network: "discord" })
    .where(eq(gatewayConnection.id, connection.id))
    .run();
  const base = {
    workspaceId: s.ids.ws,
    authorMemberId: s.ids.mokaMemberId,
    sourceThreadId: chat.threadId,
  };
  const discordOnly = addMemory(s.db, base, {
    ownerMemberId: s.ids.mokaMemberId,
    type: "permanent",
    confidence: null,
    pinned: false,
    text: "Pas de caractères ASCII",
    expiresAt: null,
    platformOnly: true,
  });
  const general = addMemory(s.db, base, {
    ownerMemberId: s.ids.mokaMemberId,
    type: "permanent",
    confidence: null,
    pinned: false,
    text: "Préfère les réponses courtes",
    expiresAt: null,
    platformOnly: false,
  });
  expect(discordOnly.platform).toBe("discord");
  expect(general.platform).toBe("discord");
  expect(recalledIn(s.db, chat.threadId)(discordOnly)).toBe(true);
  expect(recalledIn(s.db, "other-felis-thread")(discordOnly)).toBe(false);
  expect(recalledIn(s.db, "other-felis-thread")(general)).toBe(true);
});

test("two members use the same agent without sharing DMs, including after re-pairing", async () => {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  pair(s, connection.id, s.ids.leaUserId, "lea");
  await send(s, connection.id, {
    externalUserId: "lea",
    externalChatId: "second",
    bodyText: "Lea",
  });
  const chats = s.db.select().from(gatewayChat).all();
  expect(new Set(chats.map((row) => row.channelId)).size).toBe(2);
  expect(
    s.service.resolveLinkedMember(connection.id, "ext-owner")?.memberId,
  ).toBe(s.ids.ownerMemberId);
  pair(s, connection.id, s.ids.leaUserId, "ext-owner");
  await send(s, connection.id, { bodyText: "After" });
  const after = s.db
    .select()
    .from(message)
    .where(eq(message.bodyMd, "After"))
    .get();
  expect(after?.authorMemberId).toBe(s.ids.leaMemberId);
  expect(after?.threadId).not.toBe(chat.threadId);
});
