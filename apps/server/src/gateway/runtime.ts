import { eq } from "drizzle-orm";
import { gatewayConnection } from "../db/schema.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import {
  type GatewayDispatchDeps,
  handleApprovalAction,
  handleInbound,
} from "./dispatch.ts";
import { imessageAck, imessageInbound, imessageOutbox } from "./imessage.ts";
import { announcePresence } from "./notify.ts";
import {
  type ActiveRef,
  createRuntimeState,
  errorMessage,
  isPausedOrGone,
  missingFactory,
  type RuntimeDeps,
  type RuntimeState,
  requireConnection,
  resolveSecret,
  updateStatus,
} from "./runtime-base.ts";
import type {
  GatewayAdapter,
  GatewayAdapterCallbacks,
  GatewayAdapterContext,
  GatewayService,
} from "./types.ts";

export type { RuntimeDeps } from "./runtime-base.ts";

type Lifecycle = Pick<
  GatewayService,
  | "registerAdapter"
  | "startAll"
  | "stopAll"
  | "startConnection"
  | "stopConnection"
  | "reconnectConnection"
  | "whatsappAuthOf"
  | "handleWebhook"
  | "handleImessageIncoming"
  | "pollImessageOutbox"
  | "ackImessageOutbox"
>;

export type GatewayRuntime = {
  adapters: Map<string, GatewayAdapter>;
  dispatchDeps: GatewayDispatchDeps;
  stopConnection(connectionId: string): Promise<void>;
  api: Lifecycle;
};

function callbacksFor(
  state: RuntimeState,
  connectionId: string,
  active: ActiveRef,
): GatewayAdapterCallbacks {
  const { db } = state.deps;
  const fresh = () =>
    db
      .select()
      .from(gatewayConnection)
      .where(eq(gatewayConnection.id, connectionId))
      .get();
  return {
    onMessage: async (message) => {
      const connection = fresh();
      const adapter = active.current;
      if (!connection || !adapter) return;
      try {
        await handleInbound(state.dispatchDeps, connection, adapter, message);
      } catch (error) {
        state.deps.logger.error(
          { err: error, connectionId },
          "Gateway inbound message failed",
        );
      }
    },
    onApproval: async (action) => {
      const connection = fresh();
      const adapter = active.current;
      if (!connection || !adapter) return;
      try {
        await handleApprovalAction(
          state.dispatchDeps,
          connection,
          adapter,
          action,
        );
      } catch (error) {
        state.deps.logger.error(
          { err: error, connectionId },
          "Gateway approval action failed",
        );
      }
    },
    onAuth: (auth) => {
      state.authStates.set(connectionId, auth);
      // The account was unlinked from the phone: nothing will arrive any more.
      if (auth.phase === "error")
        updateStatus(db, connectionId, {
          status: "error",
          lastError: auth.error ?? null,
        });
    },
  };
}

async function doStartConnection(
  state: RuntimeState,
  connectionId: string,
): Promise<void> {
  const { db, logger, dataDir, origin } = state.deps;
  const connection = requireConnection(db, connectionId);
  if (connection.paused || state.adapters.has(connectionId)) return;
  const factory = state.factories.get(connection.network);
  if (!factory) throw missingFactory(connection);
  const active: ActiveRef = {};
  const context: GatewayAdapterContext = {
    connection,
    resolveSecret: (key) => resolveSecret(state.deps, connection, key),
    logger: logger.child({ connectionId, network: connection.network }),
    dataDir,
    origin,
    locale: workspaceLocale(db, connection.workspaceId),
    callbacks: callbacksFor(state, connectionId, active),
  };
  try {
    const adapter = await factory(context);
    active.current = adapter;
    updateStatus(db, connectionId, { status: "connecting", lastError: null });
    await adapter.start();
    if (isPausedOrGone(db, connectionId)) {
      await adapter.stop().catch(() => {});
      return;
    }
    state.adapters.set(connectionId, adapter);
    updateStatus(db, connectionId, { status: "connected", lastError: null });
    await announcePresence(state.deps, connectionId, adapter, true);
  } catch (error) {
    updateStatus(db, connectionId, {
      status: "error",
      lastError: errorMessage(error),
    });
    throw error;
  }
}

async function startConnection(
  state: RuntimeState,
  connectionId: string,
): Promise<void> {
  const inflight = state.starting.get(connectionId);
  if (inflight) return inflight;
  const run = doStartConnection(state, connectionId).finally(() => {
    state.starting.delete(connectionId);
  });
  state.starting.set(connectionId, run);
  return run;
}

async function stopConnection(
  state: RuntimeState,
  connectionId: string,
): Promise<void> {
  const { db, logger } = state.deps;
  const adapter = state.adapters.get(connectionId);
  if (adapter) {
    try {
      await announcePresence(state.deps, connectionId, adapter, false);
      await adapter.stop();
    } catch (error) {
      logger.warn({ err: error, connectionId }, "Gateway adapter stop failed");
    }
    state.adapters.delete(connectionId);
  }
  state.authStates.delete(connectionId);
  const row = db
    .select({ status: gatewayConnection.status })
    .from(gatewayConnection)
    .where(eq(gatewayConnection.id, connectionId))
    .get();
  if (row && row.status !== "beta_pending") {
    updateStatus(db, connectionId, { status: "disconnected", lastError: null });
  }
}

async function startAll(state: RuntimeState): Promise<void> {
  const rows = state.deps.db
    .select({ id: gatewayConnection.id })
    .from(gatewayConnection)
    .where(eq(gatewayConnection.paused, false))
    .all();
  for (const row of rows) {
    try {
      await startConnection(state, row.id);
    } catch (error) {
      state.deps.logger.warn(
        { err: error, connectionId: row.id },
        "Gateway connection failed to start",
      );
    }
  }
}

async function stopAll(state: RuntimeState): Promise<void> {
  await Promise.all(
    [...state.adapters.keys()].map((id) => stopConnection(state, id)),
  );
}

async function reconnectConnection(
  state: RuntimeState,
  connectionId: string,
): Promise<void> {
  await stopConnection(state, connectionId);
  await startConnection(state, connectionId);
}

async function handleWebhook(
  state: RuntimeState,
  connectionId: string,
  request: Request,
): Promise<Response> {
  const adapter = state.adapters.get(connectionId);
  if (!adapter?.handleWebhook) return new Response(null, { status: 404 });
  return adapter.handleWebhook(request);
}

async function handleImessageIncoming(
  state: RuntimeState,
  connectionId: string,
  payload: unknown,
): Promise<void> {
  const { db } = state.deps;
  requireConnection(db, connectionId);
  let adapter = state.adapters.get(connectionId);
  if (!adapter) {
    await startConnection(state, connectionId);
    adapter = state.adapters.get(connectionId);
  }
  if (!adapter) return;
  const fresh = requireConnection(db, connectionId);
  await handleInbound(
    state.dispatchDeps,
    fresh,
    adapter,
    imessageInbound(payload),
  );
}

/** Active adapters, auth states and the lifecycle methods of the service. */
export function createRuntime(deps: RuntimeDeps): GatewayRuntime {
  const state = createRuntimeState(deps);
  const stop = (connectionId: string) => stopConnection(state, connectionId);
  return {
    adapters: state.adapters,
    dispatchDeps: state.dispatchDeps,
    stopConnection: stop,
    api: {
      registerAdapter(network, factory) {
        state.factories.set(network, factory);
      },
      startAll: () => startAll(state),
      stopAll: () => stopAll(state),
      startConnection: (id) => startConnection(state, id),
      stopConnection: stop,
      reconnectConnection: (id) => reconnectConnection(state, id),
      whatsappAuthOf: (id) => state.authStates.get(id),
      handleWebhook: (id, request) => handleWebhook(state, id, request),
      handleImessageIncoming: (id, payload) =>
        handleImessageIncoming(state, id, payload),
      pollImessageOutbox(id) {
        requireConnection(state.deps.db, id);
        return imessageOutbox(state.deps.db, id);
      },
      ackImessageOutbox(id, ack) {
        requireConnection(state.deps.db, id);
        imessageAck(state.deps.db, id, ack);
      },
    },
  };
}
