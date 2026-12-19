import type { GatewayWhatsAppAuth } from "@felis/shared";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { gatewayConnection } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createLimitsReader, type LimitsDeps } from "../panel/limits.ts";
import type { ModelFactory } from "../runs/model.ts";
import type { GatewayDispatchDeps } from "./dispatch.ts";
import { createGuestChat } from "./guest-chat.ts";
import { createProgressState } from "./progress.ts";
import type { Vault } from "./store-helpers.ts";
import type {
  GatewayAdapter,
  GatewayAdapterFactory,
  GatewayConnectionRow,
  GatewayRuns,
} from "./types.ts";

export type RuntimeDeps = {
  db: Database;
  vault: Vault;
  codex?: LimitsDeps["codex"];
  logger: Logger;
  dataDir: string;
  origin: string;
  runs: GatewayRuns;
  modelFactory?: ModelFactory | undefined;
  factories?:
    | Partial<Record<GatewayConnectionRow["network"], GatewayAdapterFactory>>
    | undefined;
};

export type RuntimeState = {
  deps: RuntimeDeps;
  adapters: Map<string, GatewayAdapter>;
  starting: Map<string, Promise<void>>;
  authStates: Map<string, GatewayWhatsAppAuth>;
  factories: Map<GatewayConnectionRow["network"], GatewayAdapterFactory>;
  dispatchDeps: GatewayDispatchDeps;
};

export type ActiveRef = { current?: GatewayAdapter | undefined };
export type StatusPatch = {
  status?: GatewayConnectionRow["status"] | undefined;
  lastError?: string | null | undefined;
};

export function requireConnection(
  db: Database,
  connectionId: string,
): GatewayConnectionRow {
  const row = db
    .select()
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "gateway:errors.connectionNotFound");
  }
  return row;
}

export function updateStatus(
  db: Database,
  connectionId: string,
  patch: StatusPatch,
): void {
  db.update(gatewayConnection)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(gatewayConnection.id, connectionId))
    .run();
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return String(error).slice(0, 500);
}

export function resolveSecret(
  deps: RuntimeDeps,
  connection: GatewayConnectionRow,
  key: string,
): string {
  const ref = connection.secretRefsJson[key];
  if (!ref) {
    throw new AppError(
      "SECRET_NOT_FOUND",
      "common:errors.vault.secretNotFound",
    );
  }
  return deps.vault.resolve(connection.workspaceId, ref);
}

export function isPausedOrGone(db: Database, connectionId: string): boolean {
  const row = db
    .select({ paused: gatewayConnection.paused })
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .get();
  return !row || row.paused;
}

export function createRuntimeState(deps: RuntimeDeps): RuntimeState {
  const adapters = new Map<string, GatewayAdapter>();
  const factories = new Map<
    GatewayConnectionRow["network"],
    GatewayAdapterFactory
  >();
  for (const [network, factory] of Object.entries(deps.factories ?? {})) {
    if (factory) {
      factories.set(network as GatewayConnectionRow["network"], factory);
    }
  }
  return {
    deps,
    adapters,
    starting: new Map(),
    authStates: new Map(),
    factories,
    dispatchDeps: {
      db: deps.db,
      runs: deps.runs,
      origin: deps.origin,
      dataDir: deps.dataDir,
      logger: deps.logger,
      adapterFor: (id) => adapters.get(id),
      progress: createProgressState(),
      guestChat: createGuestChat(deps),
      limitsOf: createLimitsReader(deps),
    },
  };
}

export function missingFactory(connection: GatewayConnectionRow): AppError {
  if (connection.network === "whatsapp" && connection.mode === "agent") {
    return new AppError("BETA_PENDING", "gateway:errors.betaAdapterPending");
  }
  return new AppError(
    "UNSUPPORTED_NETWORK",
    "gateway:errors.unsupportedNetwork",
  );
}
