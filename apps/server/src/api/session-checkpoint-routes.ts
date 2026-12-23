import { sessionCheckpointsSchema } from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { forgetSessionChanges } from "../projects/session-changes.ts";
import {
  listCheckpoints,
  restoreCheckpoint,
} from "../projects/session-checkpoint.ts";
import { sessionLink } from "../projects/session-link.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import { assertSessionIdle } from "./project-session-routes.ts";
import type { SessionEnv } from "./session.ts";
import { sessionIn } from "./session-responder-routes.ts";

type Resolve = (context: Context<SessionEnv>) => string;

const base = "/workspaces/:workspaceId/projects/:projectId/sessions/:sessionId";

/** A session's checkpoints: one per turn, to list and to go back to (D-177). */
export function sessionCheckpointRoutes(
  db: Database,
  links: Pick<MachineLinks, "of"> | undefined,
  ids: { projectIdOf: Resolve },
) {
  const target = (context: Context<SessionEnv>) => {
    const projectId = ids.projectIdOf(context);
    requireRunning(db, projectId);
    const session = sessionIn(
      db,
      projectId,
      context.req.param("sessionId") ?? "",
    );
    // An ended session's worktree is gone: nothing to list or restore.
    if (session.state !== "active") {
      throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
    }
    const link = sessionLink(projectLink(db, links, projectId), session.path);
    return { session, link };
  };
  return new Hono<SessionEnv>()
    .get(`${base}/checkpoints`, async (context) => {
      const { session, link } = target(context);
      return context.json(
        sessionCheckpointsSchema.parse({
          checkpoints: await listCheckpoints(link, session),
        }),
      );
    })
    .post(`${base}/checkpoints/:n/restore`, async (context) => {
      const { session, link } = target(context);
      assertSessionIdle(db, session.threadId);
      await restoreCheckpoint(link, session, Number(context.req.param("n")));
      forgetSessionChanges(session.projectId);
      return context.body(null, 204);
    });
}
