import type { GatewayConnectionConfig } from "@felis/shared";
import { eq } from "drizzle-orm";
import { expect, vi } from "vitest";
import { postMessage } from "../../chat/post-message.ts";
import { artifact, gatewayChat } from "../../db/schema.ts";
import { fakeTelegram } from "../adapters/testing-ports.ts";
import {
  addRun,
  addTelegram,
  createScene,
  fr,
  message,
  pair,
  type Scene,
  testOrigin,
} from "../testing.ts";

type Chat = typeof gatewayChat.$inferSelect;

async function openChat(
  s: Scene,
  config: GatewayConnectionConfig = {},
): Promise<Chat> {
  const connection = addTelegram(s, {
    config,
    secrets: { botToken: "tg-token" },
  });
  pair(s, connection.id, s.ids.ownerUserId);
  await s.service.startConnection(connection.id);
  await s.service.handleInbound(
    connection.id,
    message({ externalChatId: "1001" }),
  );
  const chat = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.connectionId, connection.id))
    .get();
  if (!chat) throw new Error("gateway chat missing");
  return chat;
}

function jobOf(s: Scene, chat: Chat, runId: string) {
  return {
    runId,
    threadId: chat.threadId,
    workspaceId: s.ids.ws,
    agentMemberId: s.ids.mokaMemberId,
  };
}

export async function toolNoticesCase(): Promise<void> {
  const s = await createScene();
  const chat = await openChat(s);
  const job = jobOf(s, chat, "r-tool");
  await s.service.onProgress(job, { type: "run.activity", tool: "web_search" });
  expect(s.fake.sent.map((one) => one.bodyText)).toEqual([
    fr("gateway:tools.webSearch"),
  ]);
  await s.service.onProgress(job, { type: "run.activity", tool: "web_search" });
  await s.service.onProgress(job, { type: "run.activity", tool: null });
  expect(s.fake.sent).toHaveLength(1);
  await s.service.onProgress(job, { type: "run.activity", tool: "bash" });
  expect(s.fake.sent.at(-1)?.bodyText).toBe(fr("gateway:tools.bash"));
  await s.service.onProgress(job, {
    type: "run.activity",
    tool: "project_bash",
  });
  expect(s.fake.sent.at(-1)?.bodyText).toBe(
    fr("gateway:tools.other", { tool: "Project bash" }),
  );
  await s.service.onProgress(
    { ...job, runId: "r-other", threadId: "ordinary-thread" },
    { type: "run.activity", tool: "bash" },
  );
  expect(s.fake.sent).toHaveLength(3);
  const off = await createScene();
  const offChat = await openChat(off, { toolNotices: false });
  await off.service.onProgress(jobOf(off, offChat, "r-off"), {
    type: "run.activity",
    tool: "bash",
  });
  expect(off.fake.sent).toEqual([]);
}

export async function telegramStreamingCase(): Promise<void> {
  const fake = fakeTelegram();
  const s = await createScene({ telegram: { createPort: () => fake.port } });
  const chat = await openChat(s, { streaming: true });
  const job = jobOf(s, chat, "r-stream");
  const startedAt = new Date("2026-12-18T10:00:00.000Z");
  addRun(s, {
    id: "r-stream",
    threadId: chat.threadId,
    status: "done",
    startedAt,
  });
  vi.useFakeTimers();
  vi.setSystemTime(startedAt);
  try {
    await s.service.onProgress(job, { type: "run.text", delta: "Bonjour" });
    expect(fake.drafts.map((one) => one.text)).toEqual(["Bonjour"]);
    await s.service.onProgress(job, { type: "run.text", delta: " à toi" });
    expect(fake.drafts).toHaveLength(1);
    vi.setSystemTime(new Date("2026-12-18T10:00:01.100Z"));
    await s.service.onProgress(job, { type: "run.text", delta: " !" });
    expect(fake.drafts.map((one) => one.text)).toEqual([
      "Bonjour",
      "Bonjour à toi !",
    ]);
    expect(fake.sent).toEqual([]);
    const createdAt = new Date("2026-12-18T10:00:00.500Z");
    s.db
      .insert(artifact)
      .values({
        id: "art-stream",
        workspaceId: s.ids.ws,
        slug: "recap",
        kind: "app",
        title: "Récap",
        visibility: "workspace",
        authorMemberId: s.ids.mokaMemberId,
        threadId: chat.threadId,
        version: 1,
        createdAt,
        updatedAt: createdAt,
      })
      .run();
    postMessage(s.db, {
      threadId: chat.threadId,
      authorMemberId: s.ids.mokaMemberId,
      bodyMd: "Bonjour à toi !",
      runId: "r-stream",
    });
    await s.service.onTurn(job, "done");
    const link = `${testOrigin}/w/${s.ids.ws}/t/${chat.threadId}?artifact=art-stream`;
    expect(fake.sent.map((one) => one.text)).toEqual([
      "Bonjour à toi !",
      fr("gateway:links.artifactCreated", {
        title: "Récap",
        url: link,
      }),
    ]);
  } finally {
    vi.useRealTimers();
  }
}

export async function plainTelegramTurnCase(): Promise<void> {
  const fake = fakeTelegram();
  const s = await createScene({ telegram: { createPort: () => fake.port } });
  const chat = await openChat(s);
  const job = jobOf(s, chat, "r-plain");
  addRun(s, {
    id: "r-plain",
    threadId: chat.threadId,
    status: "done",
    startedAt: new Date(Date.now() - 2000),
  });
  await s.service.onProgress(job, { type: "run.text", delta: "Bonjour" });
  expect(fake.drafts).toEqual([]);
  expect(fake.sent).toEqual([]);
  postMessage(s.db, {
    threadId: chat.threadId,
    authorMemberId: s.ids.mokaMemberId,
    bodyMd: "Bonjour",
    runId: "r-plain",
  });
  await s.service.onTurn(job, "done");
  expect(fake.sent.map((one) => one.text)).toEqual(["Bonjour"]);
}
