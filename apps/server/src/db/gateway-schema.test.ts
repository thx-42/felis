import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import type { Database } from "./database.ts";
import { newId } from "./id.ts";
import {
  channel,
  gatewayChat,
  gatewayConnection,
  gatewayLink,
  gatewayOutbox,
  gatewayPairing,
  gatewayPreference,
  member,
  thread,
  workspace,
} from "./schema.ts";
import { createTestDatabase } from "./testing.ts";

function seed(db: Database) {
  const workspaceId = newId();
  const ownerId = newId();
  const agentId = newId();
  const memberId = newId();
  const channelId = newId();
  const threadId = newId();
  db.insert(workspace)
    .values({
      id: workspaceId,
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "UTC",
      createdAt: new Date(),
    })
    .run();
  for (const id of [ownerId, agentId, memberId]) {
    db.insert(member)
      .values({ id, workspaceId, agentId: `agent-${id}`, role: "member" })
      .run();
  }
  db.insert(channel)
    .values({ id: channelId, workspaceId, kind: "room", name: "general" })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId,
      title: "Gateway",
      createdByMemberId: agentId,
      createdAt: new Date(),
    })
    .run();
  return { workspaceId, ownerId, agentId, memberId, channelId, threadId };
}

type Seed = ReturnType<typeof seed>;

function addConnection(
  db: Database,
  s: Seed,
  overrides: {
    agentMemberId?: string | null;
    ownerMemberId?: string | null;
  } = {},
): string {
  const id = newId();
  const now = new Date();
  db.insert(gatewayConnection)
    .values({
      id,
      workspaceId: s.workspaceId,
      network: "telegram",
      name: "Maison",
      agentMemberId:
        overrides.agentMemberId === undefined
          ? s.agentId
          : overrides.agentMemberId,
      ownerMemberId: overrides.ownerMemberId ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

function addLink(
  db: Database,
  connectionId: string,
  memberId: string,
  externalUserId = "tg-1",
) {
  db.insert(gatewayLink)
    .values({
      id: newId(),
      connectionId,
      memberId,
      externalUserId,
      linkedAt: new Date(),
    })
    .run();
}

function addPairing(
  db: Database,
  connectionId: string,
  memberId: string,
  suffix = "1",
) {
  db.insert(gatewayPairing)
    .values({
      id: newId(),
      connectionId,
      memberId,
      codeHash: `hash-${suffix}`,
      codePrefix: "ADA",
      expiresAt: new Date(),
      createdAt: new Date(),
    })
    .run();
}

function addChat(
  db: Database,
  connectionId: string,
  s: Seed,
  overrides: {
    externalChatId?: string;
    overrideAgentMemberId?: string;
  } = {},
) {
  db.insert(gatewayChat)
    .values({
      id: newId(),
      connectionId,
      externalChatId: overrides.externalChatId ?? "chat-1",
      channelId: s.channelId,
      threadId: s.threadId,
      overrideAgentMemberId: overrides.overrideAgentMemberId ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
}

function addPreference(db: Database, s: Seed, connectionId: string) {
  db.insert(gatewayPreference)
    .values({
      workspaceId: s.workspaceId,
      memberId: s.memberId,
      connectionId,
      updatedAt: new Date(),
    })
    .run();
}

function addOutbox(db: Database, connectionId: string) {
  db.insert(gatewayOutbox)
    .values({
      id: newId(),
      connectionId,
      externalChatId: "chat-1",
      bodyText: "Bonjour",
      createdAt: new Date(),
    })
    .run();
}

test("creates and reads the six gateway tables with their defaults", async () => {
  const { db, cleanup } = await createTestDatabase();
  try {
    const s = seed(db);
    const connectionId = addConnection(db, s);
    expect(db.select().from(gatewayConnection).get()).toMatchObject({
      mode: "default",
      groupPolicy: "mention",
      paused: false,
      status: "disconnected",
      accountLabel: "",
      lastError: null,
      configJson: {},
      secretRefsJson: {},
    });
    addLink(db, connectionId, s.memberId);
    expect(db.select().from(gatewayLink).get()).toMatchObject({
      externalLabel: "",
      externalUserId: "tg-1",
    });
    addPairing(db, connectionId, s.memberId);
    expect(db.select().from(gatewayPairing).get()?.consumedAt).toBeNull();
    addChat(db, connectionId, s);
    expect(db.select().from(gatewayChat).get()).toMatchObject({
      externalThreadId: "",
      title: "",
      isGroup: false,
      lastExternalMessageId: null,
    });
    addPreference(db, s, connectionId);
    expect(db.select().from(gatewayPreference).get()?.connectionId).toBe(
      connectionId,
    );
    addOutbox(db, connectionId);
    expect(db.select().from(gatewayOutbox).get()).toMatchObject({
      attachmentsJson: [],
      status: "pending",
      error: null,
      sentAt: null,
    });
  } finally {
    await cleanup();
  }
});

test("updates a connection and an outbox entry", async () => {
  const { db, cleanup } = await createTestDatabase();
  try {
    const s = seed(db);
    const connectionId = addConnection(db, s);
    db.update(gatewayConnection)
      .set({ paused: true, status: "error", lastError: "boom" })
      .run();
    expect(db.select().from(gatewayConnection).get()).toMatchObject({
      paused: true,
      status: "error",
      lastError: "boom",
    });
    addOutbox(db, connectionId);
    db.update(gatewayOutbox).set({ status: "sent", sentAt: new Date() }).run();
    expect(db.select().from(gatewayOutbox).get()?.status).toBe("sent");
  } finally {
    await cleanup();
  }
});

test("enforces unique links, chats and one preference per member", async () => {
  const { db, cleanup } = await createTestDatabase();
  try {
    const s = seed(db);
    const connectionId = addConnection(db, s);
    const otherConnectionId = addConnection(db, s);
    addLink(db, connectionId, s.memberId);
    expect(() => addLink(db, connectionId, s.ownerId)).toThrow();
    expect(() => addLink(db, connectionId, s.memberId, "tg-2")).toThrow();
    addLink(db, otherConnectionId, s.memberId);
    addChat(db, connectionId, s);
    expect(() => addChat(db, connectionId, s)).toThrow();
    addPreference(db, s, connectionId);
    expect(() => addPreference(db, s, otherConnectionId)).toThrow();
  } finally {
    await cleanup();
  }
});

test("cascades deletes from workspace, connection and member", async () => {
  const { db, cleanup } = await createTestDatabase();
  try {
    const s = seed(db);
    const connectionId = addConnection(db, s);
    addLink(db, connectionId, s.memberId);
    addPairing(db, connectionId, s.memberId);
    addChat(db, connectionId, s);
    addPreference(db, s, connectionId);
    addOutbox(db, connectionId);
    db.delete(gatewayConnection)
      .where(eq(gatewayConnection.id, connectionId))
      .run();
    expect(db.select().from(gatewayLink).all()).toEqual([]);
    expect(db.select().from(gatewayPairing).all()).toEqual([]);
    expect(db.select().from(gatewayChat).all()).toEqual([]);
    expect(db.select().from(gatewayOutbox).all()).toEqual([]);
    expect(db.select().from(gatewayPreference).get()?.connectionId).toBeNull();
    const secondId = addConnection(db, s);
    addPairing(db, secondId, s.agentId, "2");
    addChat(db, secondId, s, {
      externalChatId: "chat-2",
      overrideAgentMemberId: s.agentId,
    });
    addOutbox(db, secondId);
    db.delete(member).where(eq(member.id, s.agentId)).run();
    expect(db.select().from(gatewayConnection).get()?.agentMemberId).toBeNull();
    expect(
      db.select().from(gatewayChat).get()?.overrideAgentMemberId,
    ).toBeNull();
    expect(db.select().from(gatewayPairing).all()).toEqual([]);
    db.delete(member).where(eq(member.id, s.memberId)).run();
    expect(db.select().from(gatewayPreference).all()).toEqual([]);
    db.delete(workspace).where(eq(workspace.id, s.workspaceId)).run();
    expect(db.select().from(gatewayConnection).all()).toEqual([]);
    expect(db.select().from(gatewayChat).all()).toEqual([]);
    expect(db.select().from(gatewayOutbox).all()).toEqual([]);
  } finally {
    await cleanup();
  }
});
