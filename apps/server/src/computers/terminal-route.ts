import { Hono } from "hono";
import type { UpgradeWebSocket, WSContext } from "hono/ws";
import type { Logger } from "pino";
import { z } from "zod";
import { requireRunning } from "../api/project-files-routes.ts";
import { requireMember, requireUser, type SessionEnv } from "../api/session.ts";
import type { Auth } from "../auth/auth.ts";
import type { Database } from "../db/database.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { projectOf } from "../projects/project-store.ts";
import type { SpawnerLink } from "./link.ts";
import type { ProcessInput, ProcessRelay } from "./process-relay.ts";
import { bytesOf, screenEnd } from "./screen-route.ts";
import { closeWithSession, requireOwnOrigin } from "./socket-guard.ts";

type Deps = {
  auth: Auth;
  /** The only page allowed to open a socket. */
  origin: string;
  db: Database;
  links: Pick<MachineLinks, "of">;
  processes: ProcessRelay;
  logger: Logger;
  sessionCheckMs?: number;
};

const sizeSchema = z.object({
  cols: z.coerce.number().int().min(10).max(500).catch(80),
  rows: z.coerce.number().int().min(5).max(200).catch(24),
});

type Size = z.infer<typeof sizeSchema>;

/** The only text message the browser sends. */
const resizeSchema = z.object({
  type: z.literal("resize"),
  cols: z.number().int().min(10).max(500),
  rows: z.number().int().min(5).max(200),
});

/**
 * A terminal in a project's container, for the IDE (D-140): binary frames go
 * to the shell and come back, a text frame resizes it. Needs a running project.
 */
function terminalSession(
  deps: Deps,
  link: Pick<SpawnerLink, "request">,
  projectId: string,
  size: Size,
  headers: Headers,
) {
  let sessionId = "";
  let unwatch = () => {};
  let ready: Promise<ProcessInput | undefined> = Promise.resolve(undefined);
  const resize = async (cols: number, rows: number) => {
    try {
      await link.request({
        type: "project.terminal.resize",
        projectId,
        sessionId,
        cols,
        rows,
      });
    } catch (error) {
      deps.logger.warn({ err: error, projectId }, "Terminal not resized");
    }
  };
  return {
    onOpen(_event: unknown, socket: WSContext) {
      unwatch = closeWithSession(
        deps.auth,
        headers,
        socket,
        deps.sessionCheckMs,
      );
      const end = screenEnd(socket);
      const opened = deps.processes.open({
        output: (data) => end.send(data),
        errorOutput: (text) =>
          deps.logger.warn({ projectId, text }, "Terminal error output"),
        closed: () => end.close(),
      });
      sessionId = opened.sessionId;
      ready = Promise.all([
        link.request({
          type: "project.terminal.open",
          projectId,
          sessionId,
          ...size,
        }),
        opened.joined,
      ]).then(
        ([, input]) => input,
        (error: unknown) => {
          deps.logger.warn({ err: error, projectId }, "Terminal not opened");
          deps.processes.fail(
            sessionId,
            error instanceof Error ? error : new Error(String(error)),
          );
          return undefined;
        },
      );
    },
    async onMessage(event: { data: unknown }) {
      if (typeof event.data === "string") {
        const parsed = resizeSchema.safeParse(safeJson(event.data));
        if (parsed.success) await resize(parsed.data.cols, parsed.data.rows);
        else deps.logger.warn({ projectId }, "Invalid terminal message");
        return;
      }
      const bytes = bytesOf(event.data);
      if (bytes) (await ready)?.write(bytes);
    },
    onClose() {
      unwatch();
      deps.processes.end(sessionId);
    },
  };
}

/**
 * A terminal in a project's container, for the IDE (D-140): binary frames go
 * to the shell and come back, a text frame resizes it. Needs a running project.
 */
export function mountTerminal(
  app: Hono,
  upgrade: UpgradeWebSocket,
  deps: Deps,
): void {
  const terminals = new Hono<
    SessionEnv & { Variables: { projectId: string; machineId: string } }
  >();
  const handler = upgrade((context) =>
    terminalSession(
      deps,
      deps.links.of(context.var.machineId),
      context.var.projectId,
      sizeSchema.parse({
        cols: context.req.query("cols"),
        rows: context.req.query("rows"),
      }),
      context.req.raw.headers,
    ),
  );
  terminals.get(
    "/workspaces/:workspaceId/projects/:projectId/terminal",
    // Per route: a `use` here would guard every /api route mounted after.
    requireOwnOrigin(deps.origin),
    requireUser(deps.auth),
    async (context, next) => {
      const workspaceId = context.req.param("workspaceId") ?? "";
      const projectId = context.req.param("projectId") ?? "";
      requireMember(deps.db, context.var.userId, workspaceId);
      const project = projectOf(deps.db, workspaceId, projectId);
      requireRunning(deps.db, projectId);
      context.set("projectId", projectId);
      context.set("machineId", project.machineId);
      await next();
    },
    handler,
  );
  app.route("/api", terminals);
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
