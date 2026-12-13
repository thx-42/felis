import {
  type ProjectSession,
  type SessionResponder,
  sessionModeSchema,
  sessionResponderSchema,
  z,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  sessionsOf,
  setMode,
  setResponder,
} from "../projects/project-sessions.ts";
import { requireResponder } from "../projects/session-create.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Resolve = (context: Context<SessionEnv>) => string;

/** The session named in the path, among the project's. */
export function sessionIn(
  db: Database,
  projectId: string,
  id: string,
): ProjectSession {
  const found = sessionsOf(db, projectId).find((entry) => entry.id === id);
  if (found === undefined)
    throw new AppError("NOT_FOUND", "api:errors.notFound");
  return found;
}

/** Who answers a session and what it may do unasked (D-175, D-176): free to change, until it ends. */
export function sessionResponderRoutes(
  db: Database,
  ids: { projectIdOf: Resolve },
) {
  const base =
    "/workspaces/:workspaceId/projects/:projectId/sessions/:sessionId";
  const active = (context: Context<SessionEnv>) => {
    const projectId = ids.projectIdOf(context);
    const id = context.req.param("sessionId") ?? "";
    const session = sessionIn(db, projectId, id);
    if (session.state !== "active") {
      throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
    }
    return { projectId, id, session };
  };
  return new Hono<SessionEnv>()
    .put(
      `${base}/mode`,
      jsonBody(z.strictObject({ mode: sessionModeSchema })),
      (context) => {
        const { projectId, id } = active(context);
        setMode(db, id, context.req.valid("json").mode);
        return context.json(sessionIn(db, projectId, id));
      },
    )
    .put(`${base}/responder`, jsonBody(sessionResponderSchema), (context) => {
      const { projectId, id, session } = active(context);
      const responder: SessionResponder = context.req.valid("json");
      requireResponder(db, session.agentMemberId, responder);
      setResponder(db, id, responder);
      return context.json(sessionIn(db, projectId, id));
    });
}
