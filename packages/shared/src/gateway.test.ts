import { expect, test } from "vitest";
import {
  createGatewayConnectionSchema,
  gatewayConnectionConfigSchema,
  gatewayConnectionSchema,
  gatewayModeSchema,
  gatewayNetworkSchema,
  gatewayOverviewSchema,
  gatewayPreferenceInputSchema,
  gatewaySlackManifest,
  gatewayStatuses,
  gatewayWhatsAppAuthSchema,
  imessageBridgeAckSchema,
  imessageBridgeIncomingSchema,
  imessageBridgeOutboxItemSchema,
  imessageModeSchema,
  updateGatewayConnectionSchema,
  whatsappModeSchema,
} from "./gateway.ts";

const base = { network: "telegram", name: "Maison", agentMemberId: "member-1" };

test("accepts the known networks, modes and statuses and refuses others", () => {
  expect(gatewayNetworkSchema.parse("whatsapp")).toBe("whatsapp");
  expect(gatewayNetworkSchema.safeParse("signal").success).toBe(false);
  expect(whatsappModeSchema.safeParse("agent").success).toBe(true);
  expect(imessageModeSchema.safeParse("mac").success).toBe(true);
  expect(imessageModeSchema.safeParse("photon").success).toBe(true);
  expect(gatewayModeSchema.safeParse("cloud").success).toBe(true);
  expect(gatewayModeSchema.safeParse("photon").success).toBe(true);
  expect(gatewayModeSchema.safeParse("fax").success).toBe(false);
  expect(gatewayStatuses).toContain("beta_pending");
});

test("parses a connection request and enforces its bounds", () => {
  const parsed = createGatewayConnectionSchema.parse({
    ...base,
    mode: "default",
    config: { botUsername: "felis_bot" },
    secrets: { token: "123:abc" },
  });
  expect(parsed.name).toBe("Maison");
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, name: "" }).success,
  ).toBe(false);
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, name: "x".repeat(41) })
      .success,
  ).toBe(false);
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, network: "signal" })
      .success,
  ).toBe(false);
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, mode: "fax" }).success,
  ).toBe(false);
});

test("keeps raw secrets out of config and caps the secrets map", () => {
  expect(
    gatewayConnectionConfigSchema.safeParse({ token: "secret" }).success,
  ).toBe(false);
  expect(
    gatewayConnectionConfigSchema.parse({
      homeserverUrl: "https://matrix.org",
      matrixUserId: "@ada:matrix.org",
      e2ee: true,
    }).e2ee,
  ).toBe(true);
  expect(
    gatewayConnectionConfigSchema.parse({ photonProjectId: "proj-1" })
      .photonProjectId,
  ).toBe("proj-1");
  const six = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`key${index}`, "value"]),
  );
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, secrets: six }).success,
  ).toBe(false);
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, secrets: { token: "" } })
      .success,
  ).toBe(false);
  expect(
    createGatewayConnectionSchema.safeParse({
      ...base,
      secrets: { token: "x".repeat(4097) },
    }).success,
  ).toBe(false);
  const five = Object.fromEntries(
    Array.from({ length: 5 }, (_, index) => [`key${index}`, "value"]),
  );
  expect(
    createGatewayConnectionSchema.safeParse({ ...base, secrets: five }).success,
  ).toBe(true);
});

test("parses updates, preferences, WhatsApp auth and bridge payloads", () => {
  expect(updateGatewayConnectionSchema.parse({ paused: true })).toEqual({
    paused: true,
  });
  expect(
    updateGatewayConnectionSchema.safeParse({ network: "telegram" }).success,
  ).toBe(false);
  expect(gatewayPreferenceInputSchema.parse({ connectionId: null })).toEqual({
    connectionId: null,
  });
  expect(
    gatewayPreferenceInputSchema.safeParse({ connectionId: null, extra: 1 })
      .success,
  ).toBe(false);
  expect(gatewayWhatsAppAuthSchema.parse({ phase: "idle" })).toEqual({
    phase: "idle",
  });
  expect(gatewayWhatsAppAuthSchema.safeParse({ phase: "lost" }).success).toBe(
    false,
  );
  const incoming = imessageBridgeIncomingSchema.parse({
    externalMessageId: "m-1",
    externalChatId: "chat-1",
    externalUserId: "+33600000000",
    bodyText: "Salut",
    sentAt: 1_700_000_000_000,
  });
  expect(incoming).toMatchObject({
    externalThreadId: "",
    externalLabel: "",
    isGroup: false,
  });
  const outbox = imessageBridgeOutboxItemSchema.parse({
    id: "o-1",
    externalChatId: "chat-1",
    bodyText: "Bonjour",
    attachments: [],
    createdAt: 1_700_000_000_000,
  });
  expect(outbox.id).toBe("o-1");
  expect(
    imessageBridgeAckSchema.safeParse({
      id: "o-1",
      status: "failed",
      error: "blocked",
    }).success,
  ).toBe(true);
  expect(
    imessageBridgeAckSchema.safeParse({ id: "o-1", status: "pending" }).success,
  ).toBe(false);
});

test("parses a connection and the settings overview", () => {
  const now = 1_700_000_000_000;
  const connection = gatewayConnectionSchema.parse({
    id: "c-1",
    workspaceId: "w-1",
    network: "telegram",
    mode: "default",
    name: "Maison",
    accountLabel: "@felis_bot",
    agentMemberId: "m-agent",
    ownerMemberId: null,
    groupPolicy: "mention",
    paused: false,
    status: "connected",
    lastError: null,
    config: { botUsername: "felis_bot" },
    hasSecret: true,
    secretName: "gateway-telegram-maison",
    conversationCount: 2,
    links: [
      {
        id: "l-1",
        connectionId: "c-1",
        memberId: "m-human",
        externalUserId: "42",
        externalLabel: "Léo",
        linkedAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });
  const overview = gatewayOverviewSchema.parse({
    connections: [connection],
    notifyConnectionId: "c-1",
    canManage: true,
    selfMemberId: "m-human",
    macMachines: [
      {
        id: "mac-1",
        name: "Mac mini",
        online: true,
        imessageAccount: "ada@icloud.com",
      },
    ],
  });
  expect(overview.connections[0]?.links[0]?.externalLabel).toBe("Léo");
});

const descriptions = {
  new: "New conversation",
  sessions: "List sessions",
  resume: "Resume session",
  stop: "Stop the reply",
  agent: "Switch agent",
  status: "What it is doing",
  limits: "Provider limits",
  help: "Commands",
};

test("builds a Slack manifest with Socket Mode and the needed bot scopes", () => {
  const manifest = gatewaySlackManifest(descriptions, "Felis Bot");
  expect(manifest).toContain('name: "Felis Bot"');
  expect(manifest).toContain("socket_mode_enabled: true");
  expect(manifest).toContain("is_enabled: true");
  for (const scope of [
    "app_mentions:read",
    "channels:history",
    "chat:write",
    "commands",
    "files:read",
    "files:write",
    "im:history",
    "im:read",
    "im:write",
    "groups:history",
    "mpim:history",
    "reactions:write",
  ]) {
    expect(manifest).toContain(`- ${scope}`);
  }
  expect(manifest).toContain("  slash_commands:");
  for (const command of [
    "/new",
    "/sessions",
    "/resume",
    "/stop",
    "/agent",
    "/felis-status",
    "/limits",
    "/help",
  ]) {
    expect(manifest).toContain(`- command: ${command}`);
  }
  expect(manifest).not.toContain("    url:");
  expect(manifest).not.toContain("- command: /status");
  expect(gatewaySlackManifest(descriptions)).toContain('name: "felis"');
});
