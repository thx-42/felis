import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { postMessage } from "../../chat/post-message.ts";
import { unreadCount } from "../../chat/unread.ts";
import { artifact, gatewayChat, gatewayConnection } from "../../db/schema.ts";
import { createAgentNotices } from "../../push/agent-notices.ts";
import {
  addCall,
  addRun,
  createScene,
  fr,
  lastSent,
  send,
  startedChat,
  testOrigin,
} from "../testing.ts";

export async function approvalsCase(): Promise<void> {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  addRun(s, { id: "r-appr", threadId: chat.threadId });
  addCall(s, { id: "tc-1", runId: "r-appr", threadId: chat.threadId });
  await send(s, connection.id, { bodyText: " oui " });
  expect(s.calls.decide).toEqual([
    {
      userId: s.ids.ownerUserId,
      toolCallId: "tc-1",
      decision: { decision: "allow" },
    },
  ]);
  expect(lastSent(s)).toBe(fr("gateway:approval.decidedAllow"));
  addCall(s, {
    id: "tc-2",
    runId: "r-appr",
    threadId: chat.threadId,
    summary: "git push",
  });
  await send(s, connection.id, { bodyText: "non" });
  expect(s.calls.decide.at(-1)).toEqual({
    userId: s.ids.ownerUserId,
    toolCallId: "tc-2",
    decision: { decision: "deny" },
  });
  expect(lastSent(s)).toBe(fr("gateway:approval.decidedDeny"));
  addCall(s, { id: "tc-3", runId: "r-appr", threadId: chat.threadId });
  await s.service.handleApprovalAction(connection.id, {
    toolCallId: "tc-3",
    allow: true,
    externalChatId: "chat-1",
    externalThreadId: "",
    externalUserId: "stranger",
  });
  expect(s.calls.decide).toHaveLength(2);
  await s.service.handleApprovalAction(connection.id, {
    toolCallId: "tc-3",
    allow: true,
    externalChatId: "chat-1",
    externalThreadId: "",
    externalUserId: "ext-owner",
  });
  expect(s.calls.decide.at(-1)).toEqual({
    userId: s.ids.ownerUserId,
    toolCallId: "tc-3",
    decision: { decision: "allow" },
  });
  expect(lastSent(s)).toBe(fr("gateway:approval.decidedAllow"));
  expect(s.calls.respond).toHaveLength(1);
}

/** Any network, group or not, earlier session or not: no app alert for anyone. */
function expectNoAlertAnywhere(
  s: Awaited<ReturnType<typeof createScene>>,
  chat: { id: string; threadId: string; connectionId: string },
): void {
  s.db
    .update(gatewayConnection)
    .set({ network: "discord" })
    .where(eq(gatewayConnection.id, chat.connectionId))
    .run();
  s.db
    .update(gatewayChat)
    .set({ isGroup: true })
    .where(eq(gatewayChat.id, chat.id))
    .run();
  expect(unreadCount(s.db, chat.threadId, s.ids.leaMemberId)).toBe(0);
}

export async function doneTurnCase(): Promise<void> {
  const s = await createScene();
  const { chat } = await startedChat(s);
  addRun(s, {
    id: "r-done",
    threadId: chat.threadId,
    status: "done",
    startedAt: new Date(Date.now() - 2000),
  });
  postMessage(s.db, {
    threadId: chat.threadId,
    authorMemberId: s.ids.mokaMemberId,
    bodyMd: "Voilà le récap.",
    runId: "r-done",
  });
  const notices: string[] = [];
  createAgentNotices({
    db: s.db,
    pusher: { notifyUser: async (id) => void notices.push(id) },
  }).spoke(chat.threadId, s.ids.mokaMemberId);
  expect(notices).toEqual([]);
  expect(unreadCount(s.db, chat.threadId, s.ids.ownerMemberId)).toBe(0);
  const artifactId = "art-1";
  const now = new Date();
  s.db
    .insert(artifact)
    .values({
      id: artifactId,
      workspaceId: s.ids.ws,
      slug: "depenses",
      kind: "app",
      title: "Dépenses",
      visibility: "workspace",
      authorMemberId: s.ids.mokaMemberId,
      threadId: chat.threadId,
      version: 1,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  await s.service.onTurn(
    {
      runId: "r-done",
      threadId: chat.threadId,
      workspaceId: s.ids.ws,
      agentMemberId: s.ids.mokaMemberId,
    },
    "done",
  );
  const link = `${testOrigin}/w/${s.ids.ws}/t/${chat.threadId}?artifact=${artifactId}`;
  expect(lastSent(s)).toBe(
    `Voilà le récap.\n\n${fr("gateway:links.artifactCreated", {
      title: "Dépenses",
      url: link,
    })}`,
  );
  expect(s.fake.sent.at(-1)?.externalChatId).toBe("chat-1");
  await send(s, chat.connectionId, { bodyText: "/new" });
  expect(unreadCount(s.db, chat.threadId, s.ids.ownerMemberId)).toBe(0);
  expectNoAlertAnywhere(s, chat);
}

export async function waitingApprovalCase(): Promise<void> {
  const s = await createScene();
  const { chat } = await startedChat(s);
  addRun(s, { id: "r-wait", threadId: chat.threadId });
  addCall(s, {
    id: "tc-wait",
    runId: "r-wait",
    threadId: chat.threadId,
    summary: "git push",
  });
  const job = {
    runId: "r-wait",
    threadId: chat.threadId,
    workspaceId: s.ids.ws,
    agentMemberId: s.ids.mokaMemberId,
  };
  await s.service.onTurn(job, "waiting");
  expect(s.fake.approvals.at(-1)).toEqual({
    externalChatId: "chat-1",
    externalThreadId: "",
    toolCallId: "tc-wait",
    summary: "git push",
    allowLabel: fr("gateway:approval.allow"),
    denyLabel: fr("gateway:approval.deny"),
  });
  addRun(s, { id: "r-ask", threadId: chat.threadId });
  postMessage(s.db, {
    threadId: chat.threadId,
    authorMemberId: s.ids.mokaMemberId,
    bodyMd: "Quelle couleur ?",
    runId: "r-ask",
  });
  await s.service.onTurn({ ...job, runId: "r-ask" }, "waiting");
  expect(lastSent(s)).toBe("Quelle couleur ?");
}

export async function notifyMemberCase(): Promise<void> {
  const s = await createScene();
  const { connection } = await startedChat(s);
  s.service.setPreference(s.ids.ws, s.ids.ownerUserId, connection.id);
  await s.service.notifyMember(s.ids.ws, s.ids.ownerUserId, {
    title: "Rappel",
    body: "Le goal avance",
    url: `/w/${s.ids.ws}/goals/1`,
  });
  expect(lastSent(s)).toBe(
    `Rappel\nLe goal avance\n${testOrigin}/w/${s.ids.ws}/goals/1`,
  );
  expect(s.fake.sent.at(-1)?.externalChatId).toBe("chat-1");
  s.fake.sent.length = 0;
  s.service.setPreference(s.ids.ws, s.ids.ownerUserId, null);
  await s.service.notifyMember(s.ids.ws, s.ids.ownerUserId, {
    title: "Rappel",
    body: "Le goal avance",
    url: `/w/${s.ids.ws}/goals/1`,
  });
  expect(s.fake.sent).toEqual([]);
}

export async function waitingTextCase(): Promise<void> {
  const s = await createScene({ supportsButtons: false });
  const { chat } = await startedChat(s);
  addRun(s, { id: "r-text", threadId: chat.threadId });
  addCall(s, {
    id: "tc-text",
    runId: "r-text",
    threadId: chat.threadId,
    summary: "git push",
  });
  await s.service.onTurn(
    {
      runId: "r-text",
      threadId: chat.threadId,
      workspaceId: s.ids.ws,
      agentMemberId: s.ids.mokaMemberId,
    },
    "waiting",
  );
  expect(lastSent(s)).toBe(
    [
      fr("gateway:approval.prompt", { summary: "git push" }),
      fr("gateway:approval.replyHint"),
    ].join("\n"),
  );
}
