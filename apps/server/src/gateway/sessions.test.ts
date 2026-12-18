import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, expect, onTestFinished, test } from "vitest";
import { folderComputers } from "../computers/testing.ts";
import { gatewayChat, message } from "../db/schema.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { sendComputerFile } from "./files.ts";
import {
  cleanupScenes,
  createScene,
  fr,
  lastSent,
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

test("presence is sent once per transition to paired private chats only", async () => {
  const s = await createScene();
  const { connection } = await startedChat(s);
  await send(s, connection.id, {
    bodyText: "Hello",
    externalChatId: "group",
    isGroup: true,
    mentionedBot: true,
  });
  s.fake.sent.length = 0;
  await s.service.stopAll();
  await s.service.stopAll();
  await s.service.startAll();
  await s.service.startAll();
  expect(s.fake.sent.map((m) => [m.externalChatId, m.bodyText])).toEqual([
    ["chat-1", fr("gateway:presence.offline", { name: connection.name })],
    ["chat-1", fr("gateway:presence.online", { name: connection.name })],
  ]);
});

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
