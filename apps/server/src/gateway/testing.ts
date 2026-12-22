import { dirname } from "node:path";
import {
  type CreateGatewayConnection,
  type GatewayConnection,
  type GatewayOverview,
  gatewayNetworks,
  type ToolDecision,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import pino from "pino";
import { newId } from "../db/id.ts";
import { gatewayChat } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { type TextKey, type TextParams, translate } from "../i18n/i18n.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { createVault } from "../vault/vault.ts";
import { createTelegramAdapter } from "./adapters/telegram.ts";
import type { TelegramPort } from "./adapters/telegram-port.ts";
import { createGatewayService } from "./service.ts";
import type { DbScene } from "./testing-db.ts";
import { seedWorkspace } from "./testing-db.ts";
import type {
  GatewayAdapter,
  GatewayAdapterContext,
  GatewayAdapterFactory,
  GatewayApprovalPrompt,
  GatewayInboundMessage,
  GatewayOutboundMessage,
  GatewayRuns,
  GatewayService,
  GatewayTarget,
} from "./types.ts";

export type { Ids } from "./testing-db.ts";
export { addCall, addLink, addRun } from "./testing-db.ts";

export const testOrigin = "https://felis.test";

export const fr = (key: TextKey, params?: TextParams): string =>
  translate("fr", key, params);

export async function send(
  scene: Scene,
  connectionId: string,
  overrides: Partial<GatewayInboundMessage> = {},
): Promise<void> {
  await scene.service.handleInbound(connectionId, message(overrides));
}

export function lastSent(scene: Scene): string | undefined {
  return scene.fake.sent.at(-1)?.bodyText;
}

export function caught(run: () => unknown): unknown {
  try {
    run();
    return undefined;
  } catch (error) {
    return error;
  }
}

export type RunsCalls = {
  respond: {
    threadId: string;
    posted?: { messageId: string; bodyMd: string; userId: string };
    agents: string[];
  }[];
  decide: {
    userId: string;
    toolCallId: string;
    decision: ToolDecision;
  }[];
  stopped: string[];
  notified: string[];
};

export type FakeAdapter = {
  adapter: GatewayAdapter;
  sent: GatewayOutboundMessage[];
  approvals: GatewayApprovalPrompt[];
  typing: GatewayTarget[];
  starts: () => number;
  stops: () => number;
};

export function fakeAdapter(supportsButtons = true): FakeAdapter {
  const sent: GatewayOutboundMessage[] = [];
  const approvals: GatewayApprovalPrompt[] = [];
  const typing: GatewayTarget[] = [];
  let starts = 0;
  let stops = 0;
  const adapter: GatewayAdapter = {
    supportsButtons,
    async start() {
      starts += 1;
    },
    async stop() {
      stops += 1;
    },
    async send(message) {
      sent.push(message);
    },
    sendTyping(target) {
      typing.push(target);
    },
    async sendApproval(prompt) {
      approvals.push(prompt);
    },
  };
  return {
    adapter,
    sent,
    approvals,
    typing,
    starts: () => starts,
    stops: () => stops,
  };
}

export function stubRuns() {
  const calls: RunsCalls = {
    respond: [],
    decide: [],
    stopped: [],
    notified: [],
  };
  const runs: GatewayRuns = {
    respond(threadId, posted, agents = []) {
      calls.respond.push({ threadId, ...(posted && { posted }), agents });
    },
    async decide(input) {
      calls.decide.push(input);
    },
    async stopThread(threadId) {
      calls.stopped.push(threadId);
    },
    runningIn: () => undefined,
    signals: {
      notify(workspaceId) {
        calls.notified.push(workspaceId);
      },
    },
  };
  return { runs, calls };
}

export type Scene = DbScene & {
  vault: ReturnType<typeof createVault>;
  runs: GatewayRuns;
  calls: RunsCalls;
  service: GatewayService;
  fake: FakeAdapter;
  logger: Logger;
  contexts: Map<string, GatewayAdapterContext>;
};

const cleanups: (() => Promise<void>)[] = [];

export async function cleanupScenes(): Promise<void> {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) await cleanup();
  }
}

export async function createScene(
  options: {
    supportsButtons?: boolean;
    telegram?: { createPort: (token: string) => TelegramPort };
  } = {},
): Promise<Scene> {
  const database = await createTestDatabase();
  const db = database.db;
  const registry = createSecretRegistry();
  const vault = createVault({ db, key: Buffer.alloc(32, 7), registry });
  const ids = seedWorkspace(db);
  const { runs, calls } = stubRuns();
  const fake = fakeAdapter(options.supportsButtons ?? true);
  const logger = pino({ level: "silent" });
  const contexts = new Map<string, GatewayAdapterContext>();
  const factories: Partial<
    Record<(typeof gatewayNetworks)[number], GatewayAdapterFactory>
  > = {};
  for (const network of gatewayNetworks) {
    const telegram = options.telegram;
    factories[network] =
      network === "telegram" && telegram
        ? (context) => {
            contexts.set(context.connection.id, context);
            return createTelegramAdapter(context, {
              createPort: telegram.createPort,
            });
          }
        : (context) => {
            contexts.set(context.connection.id, context);
            return fake.adapter;
          };
  }
  const service = createGatewayService({
    db,
    vault,
    logger,
    dataDir: dirname(database.filePath),
    origin: testOrigin,
    runs,
    factories,
  });
  cleanups.push(async () => database.cleanup());
  return { db, vault, ids, runs, calls, service, fake, logger, contexts };
}

export function message(
  overrides: Partial<GatewayInboundMessage> = {},
): GatewayInboundMessage {
  return {
    externalMessageId: newId(),
    externalChatId: "chat-1",
    externalThreadId: "",
    externalUserId: "ext-owner",
    externalLabel: "Owner",
    bodyText: "Bonjour",
    isGroup: false,
    mentionedBot: false,
    ...overrides,
  };
}

export function addTelegram(
  scene: Scene,
  overrides: Partial<CreateGatewayConnection> = {},
): GatewayConnection {
  return scene.service.createConnection(scene.ids.ws, scene.ids.ownerUserId, {
    network: "telegram",
    name: "Maison",
    agentMemberId: scene.ids.mokaMemberId,
    ...overrides,
  });
}

export function pair(
  scene: Scene,
  connectionId: string,
  userId: string,
  externalUserId = "ext-owner",
): void {
  const { code } = scene.service.createPairingCode(
    scene.ids.ws,
    userId,
    connectionId,
  );
  const result = scene.service.tryConsumePairing(
    connectionId,
    externalUserId,
    "Owner",
    code,
  );
  if (result.status !== "linked") {
    throw new Error(`pairing failed: ${result.status}`);
  }
}

export function overview(scene: Scene, userId: string): GatewayOverview {
  return scene.service.getOverview(scene.ids.ws, userId);
}

export async function startedChat(
  scene: Scene,
  externalUserId = "ext-owner",
): Promise<{
  connection: GatewayConnection;
  chat: typeof gatewayChat.$inferSelect;
}> {
  const connection = addTelegram(scene);
  pair(scene, connection.id, scene.ids.ownerUserId, externalUserId);
  await scene.service.startConnection(connection.id);
  await scene.service.handleInbound(
    connection.id,
    message({ externalUserId, bodyText: "Bonjour" }),
  );
  const chat = scene.db
    .select()
    .from(gatewayChat)
    .where(eq(gatewayChat.connectionId, connection.id))
    .get();
  if (!chat) throw new Error("gateway chat was not created");
  return { connection, chat };
}
