import { Hono } from "hono";
import type { UpgradeWebSocket, WSContext } from "hono/ws";
import type { Logger } from "pino";
import { agentAllowed, agentComputer, agentOf } from "../api/computer.ts";
import { requireUser, type SessionEnv } from "../api/session.ts";
import { computerFor } from "../api/workspace-computers.ts";
import type { Auth } from "../auth/auth.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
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

/** Where a screen goes: a computer named, or the one an agent uses. */
async function target(deps: Deps, userId: string, path: string, id: string) {
  if (path.includes("/computers/")) return computerFor(deps.db, userId, id).id;
  const agent = agentOf(deps.db, userId, id);
  const computerId = agentComputer(
    deps.computers,
    agent,
    await agentAllowed(deps.db, agent),
  );
  if (computerId === null) {
    throw new AppError("NO_COMPUTER", "computers:errors.noComputer");
  }
  return computerId;
}

/**
 * The browser's screen: noVNC connects here with its session; the spawner is
 * asked to join from the computer's side. Closing the last screen of a
 * computer gives it back to the agents.
 */
export function mountScreen(
  app: Hono,
  upgrade: UpgradeWebSocket,
  deps: Deps,
): void {
  const open = new Map<string, number>();
  const screens = new Hono<
    SessionEnv & { Variables: { computerId: string } }
  >();
  const handler = upgrade((context) => {
    const computerId = context.var.computerId;
    let sessionId = "";
    let unwatch = () => {};
    const headers = context.req.raw.headers;
    return {
      async onOpen(_event, socket) {
        unwatch = closeWithSession(deps.auth, headers, socket);
        open.set(computerId, (open.get(computerId) ?? 0) + 1);
        sessionId = deps.relay.open(screenEnd(socket));
        try {
          await deps.computers.control(computerId, "start");
          await deps.link.request({
            type: "screen.open",
            computerId,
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
        unwatch();
        deps.relay.end(sessionId);
        const left = (open.get(computerId) ?? 1) - 1;
        open.set(computerId, left);
        if (left === 0) deps.computers.takeOver(computerId, false);
      },
    };
  });
  for (const path of ["/agents/:id/screen", "/computers/:id/screen"]) {
    screens.get(
      path,
      // Per route: a `use` here would guard every /api route mounted after.
      requireOwnOrigin(deps.origin),
      requireUser(deps.auth),
      async (context, next) => {
        const id = context.req.param("id") ?? "";
        const computerId = await target(deps, context.var.userId, path, id);
        context.set("computerId", computerId);
        await next();
      },
      handler,
    );
  }
  app.route("/api", screens);
}
