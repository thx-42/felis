import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { gatewayChat, message, upload } from "../db/schema.ts";
import { betaLimitSecretsCase, betaVisibilityCase } from "./cases/beta.ts";
import {
  commandsInfoCase,
  commandsThreadCase,
  limitsCase,
} from "./cases/commands.ts";
import {
  defaultDenyCase,
  discordChannelsCase,
  dmSessionCase,
  groupPoliciesCase,
  legacyDmCase,
  pairingCodeCase,
  pairingInboundCase,
} from "./cases/core.ts";
import {
  plainTelegramTurnCase,
  telegramStreamingCase,
  toolNoticesCase,
} from "./cases/progress.ts";
import {
  approvalsCase,
  doneTurnCase,
  notifyMemberCase,
  waitingApprovalCase,
  waitingTextCase,
} from "./cases/turns.ts";
import {
  addCall,
  addRun,
  addTelegram,
  cleanupScenes,
  createScene,
  overview,
  send,
  startedChat,
} from "./testing.ts";

afterEach(cleanupScenes);

test(
  "default-deny: unlinked senders get nothing and a paused connection is silent",
  defaultDenyCase,
);
test(
  "legacy Telegram chats leave the main DM on the next message",
  legacyDmCase,
);
test("limits lists accessible providers in private chats only", limitsCase);
test("pairing codes are hashed, single-use, and expire", pairingCodeCase);
test("pairing in felis links the account and confirms", pairingInboundCase);
test(
  "Discord requires a connection and scopes automatic replies to the selected channel",
  discordChannelsCase,
);
test("group policies allow mentions, all messages, or none", groupPoliciesCase);
test("slash commands report status, switch agents, and help", commandsInfoCase);
test(
  "a private message opens its own session, not the main conversation",
  dmSessionCase,
);
test(
  "slash commands open a new thread and stop a waiting run",
  commandsThreadCase,
);
test("approvals accept oui/non text replies and native buttons", approvalsCase);
test("a finished turn sends agent text and artifact links", doneTurnCase);
test(
  "a waiting turn sends its approval prompt or question",
  waitingApprovalCase,
);
test(
  "a waiting turn without buttons sends text approval hint",
  waitingTextCase,
);
test("notifications follow the member's gateway preference", notifyMemberCase);
test(
  "personal WhatsApp Agent beta: five max and vault secrets",
  betaLimitSecretsCase,
);
test(
  "personal WhatsApp Agent beta: visibility and admin-only networks",
  betaVisibilityCase,
);
test(
  "tool notices: one message per started tool, none when off or unlinked",
  toolNoticesCase,
);
test(
  "telegram streaming: throttled drafts and no duplicate final text",
  telegramStreamingCase,
);
test(
  "telegram without streaming keeps the turn-end delivery",
  plainTelegramTurnCase,
);

test("an account unlinked from the phone turns its connection into an error", async () => {
  const s = await createScene();
  const connection = addTelegram(s);
  await s.service.startConnection(connection.id);
  const status = () =>
    overview(s, s.ids.ownerUserId).connections.find(
      (one) => one.id === connection.id,
    )?.status;
  expect(status()).toBe("connected");
  s.contexts
    .get(connection.id)
    ?.callbacks.onAuth?.({ phase: "error", error: "logged_out" });
  expect(status()).toBe("error");
  await s.service.reconnectConnection(connection.id);
  expect(status()).toBe("connected");
});

test("a « yes » sent with a file decides the ask and keeps the file", async () => {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  const { threadId } = chat;
  addRun(s, { id: "r-file", threadId });
  addCall(s, { id: "tc-file", runId: "r-file", threadId });
  const before = s.calls.respond.length;
  await send(s, connection.id, {
    bodyText: "oui",
    files: [
      {
        name: "devis.txt",
        mimeType: "text/plain",
        download: async () => new TextEncoder().encode("Devis D-7"),
      },
    ],
  });
  expect(s.calls.decide).toMatchObject([
    { toolCallId: "tc-file", decision: { decision: "allow" } },
  ]);
  const kept = s.db.select().from(upload).all();
  expect(kept.map((row) => row.name)).toEqual(["devis.txt"]);
  const said = s.db
    .select()
    .from(message)
    .where(eq(message.threadId, threadId))
    .all()
    .filter((row) => row.bodyMd === "");
  expect(said.map((row) => row.mentions)).toMatchObject([
    { files: [kept[0]?.id] },
  ]);
  // It never stands as an answer to another ask waiting in the thread.
  expect(s.calls.respond.slice(before)).toEqual([
    { threadId, agents: [s.ids.mokaMemberId] },
  ]);
});

test("a file sent with a command is kept as its own message", async () => {
  const s = await createScene();
  const { connection, chat } = await startedChat(s);
  const before = s.calls.respond.length;
  await send(s, connection.id, {
    bodyText: "/new",
    files: [
      {
        name: "devis.txt",
        mimeType: "text/plain",
        download: async () => new TextEncoder().encode("Devis D-8"),
      },
    ],
  });
  const moved = s.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.id, chat.id))
    .get();
  expect(moved?.threadId).not.toBe(chat.threadId);
  const kept = s.db.select().from(upload).all();
  expect(kept.map((row) => row.name)).toEqual(["devis.txt"]);
  const said = s.db
    .select()
    .from(message)
    .where(eq(message.threadId, moved?.threadId ?? ""))
    .all()
    .filter((row) => row.bodyMd === "");
  expect(said.map((row) => row.mentions)).toMatchObject([
    { files: [kept[0]?.id] },
  ]);
  expect(s.calls.respond.slice(before)).toEqual([
    { threadId: moved?.threadId, agents: [s.ids.mokaMemberId] },
  ]);
});
