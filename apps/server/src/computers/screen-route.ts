import { Hono } from "hono";
import type { UpgradeWebSocket, WSContext } from "hono/ws";
import type { Logger } from "pino";
import { agentInComputerFor } from "../api/computer-rights.ts";
import { requireUser, type SessionEnv } from "../api/session.ts";
import type { Auth } from "../auth/auth.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { type AgentSeat, findSeat, seatRef } from "./agent-seats.ts";
import type { SpawnerLink } from "./link.ts";
import type { ScreenRelay } from "./screen-relay.ts";
import type { Computers } from "./service.ts";
import { closeWithSession, requireOwnOrigin } from "./socket-guard.ts";

/** Binary frames, as the WebSocket libraries hand them over. */
export function bytesOf(data: unknown): Uint8Array<ArrayBuffer> | undefined {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  // Node's ws hands a Buffer; copied, so the frame owns a plain ArrayBuffer.
  if (data instanceof Uint8Array) return new Uint8Array(data);
  return undefined;
}

export function screenEnd(socket: WSContext) {
  return {
    send: (data: Uint8Array<ArrayBuffer>) => socket.send(data),
    close: () => socket.close(1000, "fin"),
  };
}

type Deps = {
  auth: Auth;
  /** The only page allowed to open a socket. */
  origin: string;
  db: Database;
  link: SpawnerLink;
  relay: ScreenRelay;
  computers: Computers;
  logger: Logger;
};

/**
 * The browser's screen: noVNC connects here with its session; the spawner is
 * asked to join from the computer's side. Looking does not wake an agent that
 * sleeps; closing its last screen gives it back its hands.
 */
export function mountScreen(
  app: Hono,
  upgrade: UpgradeWebSocket,
  deps: Deps,
): void {
  const screens = new Hono<SessionEnv & { Variables: { seat: AgentSeat } }>();
  const handler = upgrade((context) => {
    const { seat } = context.var;
    const { computerId } = seat;
    let sessionId = "";
    let endSession = () => {};
    let endWatch = () => {};
    const headers = context.req.raw.headers;
    return {
      async onOpen(_event, socket) {
        endSession = closeWithSession(deps.auth, headers, socket);
        endWatch = deps.computers.watch(seat.id);
        sessionId = deps.relay.open(screenEnd(socket));
        try {
          await deps.link.request({
            type: "screen.open",
            computerId,
            seat: seatRef(seat),
            sessionId,
          });
        } catch (error) {
          deps.logger.warn({ err: error, computerId }, "Screen not opened");
          deps.relay.end(sessionId);
        }
      },
      onMessage(event) {
        const bytes = bytesOf(event.data);
        if (bytes) deps.relay.fromBrowser(sessionId, bytes);
      },
      onClose() {
        endSession();
        deps.relay.end(sessionId);
        endWatch();
      },
    };
  });
  screens.get(
    "/computers/:id/agents/:agentId/screen",
    // Per route: a `use` here would guard every /api route mounted after.
    requireOwnOrigin(deps.origin),
    requireUser(deps.auth),
    async (context, next) => {
      const { computerId, memberId } = await agentInComputerFor(
        deps.db,
        context.var.userId,
        context.req.param("id"),
        context.req.param("agentId"),
      );
      const seat = findSeat(deps.db, computerId, memberId);
      if (!seat || seat.asleepAt !== null) {
        throw new AppError("COMPUTER_ASLEEP", "computers:errors.asleep");
      }
      context.set("seat", seat);
      await next();
    },
    handler,
  );
  app.route("/api", screens);
}
