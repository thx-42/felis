import { dirname } from "node:path";
import {
  type GatewayConnectionConfig,
  type GatewayMode,
  type GatewayNetwork,
  type GatewayWhatsAppAuth,
  gatewayConnectionConfigSchema,
} from "@felis/shared";
import pino from "pino";
import type { Database } from "../../db/database.ts";
import { newId } from "../../db/id.ts";
import { gatewayConnection } from "../../db/schema.ts";
import { createTestDatabase } from "../../db/testing.ts";
import { AppError } from "../../errors.ts";
import { workspaceLocale } from "../../i18n/workspace-locale.ts";
import { seedWorkspace } from "../testing-db.ts";
import type {
  GatewayAdapterContext,
  GatewayApprovalAction,
  GatewayConnectionRow,
  GatewayInboundMessage,
} from "../types.ts";

export type ContextOptions = {
  network: GatewayNetwork;
  mode?: GatewayMode | undefined;
  config?: GatewayConnectionConfig | undefined;
  secrets?: Record<string, string> | undefined;
};

export type AdapterTestContext = {
  context: GatewayAdapterContext;
  db: Database;
  cleanup(): Promise<void>;
  messages: GatewayInboundMessage[];
  approvals: GatewayApprovalAction[];
  auths: GatewayWhatsAppAuth[];
  resolvedSecrets: string[];
  secrets: Record<string, string>;
};

function insertConnection(
  db: Database,
  workspaceId: string,
  options: ContextOptions,
): GatewayConnectionRow {
  const now = new Date();
  const config = gatewayConnectionConfigSchema.parse(options.config ?? {});
  const row = db
    .insert(gatewayConnection)
    .values({
      id: newId(),
      workspaceId,
      network: options.network,
      mode: options.mode ?? "default",
      name: "Test",
      configJson: config,
      secretRefsJson: {},
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  if (!row) throw new Error("gateway connection was not inserted");
  return row;
}

export async function createAdapterContext(
  options: ContextOptions,
): Promise<AdapterTestContext> {
  const database = await createTestDatabase();
  const ids = seedWorkspace(database.db);
  const connection = insertConnection(database.db, ids.ws, options);
  const messages: GatewayInboundMessage[] = [];
  const approvals: GatewayApprovalAction[] = [];
  const auths: GatewayWhatsAppAuth[] = [];
  const resolvedSecrets: string[] = [];
  const secrets = options.secrets ?? {};
  const context: GatewayAdapterContext = {
    connection,
    resolveSecret(key) {
      resolvedSecrets.push(key);
      const value = secrets[key];
      if (value === undefined) {
        throw new AppError(
          "SECRET_NOT_FOUND",
          "common:errors.vault.secretNotFound",
        );
      }
      return value;
    },
    logger: pino({ level: "silent" }),
    dataDir: dirname(database.filePath),
    origin: "https://felis.test",
    locale: workspaceLocale(database.db, ids.ws),
    callbacks: {
      async onMessage(message) {
        messages.push(message);
      },
      async onApproval(action) {
        approvals.push(action);
      },
      onAuth(auth) {
        auths.push(auth);
      },
    },
  };
  return {
    context,
    db: database.db,
    cleanup: () => database.cleanup(),
    messages,
    approvals,
    auths,
    resolvedSecrets,
    secrets,
  };
}

const cleanups: (() => Promise<void>)[] = [];

export async function createTestContext(
  options: ContextOptions,
): Promise<AdapterTestContext> {
  const made = await createAdapterContext(options);
  cleanups.push(made.cleanup);
  return made;
}

export async function cleanupTestContexts(): Promise<void> {
  for (const cleanup of cleanups.splice(0)) await cleanup();
}

export const tick = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0));

export type FetchCall = { url: string; init: RequestInit | undefined };

export function fakeFetch(makeResponse: () => Response) {
  const calls: FetchCall[] = [];
  const doFetch: typeof fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    calls.push({ url, init });
    return makeResponse();
  };
  return { calls, fetch: doFetch };
}
