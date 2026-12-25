import {
  createProjectSessionSchema,
  endProjectSessionSchema,
  type ProjectSession,
} from "@felis/shared";
import { and, eq, inArray } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { endSession, sessionsOf } from "../projects/project-sessions.ts";
import { finishSessionCard } from "../projects/session-card.ts";
import {
  forgetSessionChanges,
  rememberSessionStats,
} from "../projects/session-changes.ts";
import { createSession } from "../projects/session-create.ts";
import {
  dropSessionWorktree,
  mergeSession,
  reviewSession,
} from "../projects/session-merge.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";
import { sessionIn } from "./session-responder-routes.ts";
import { jsonBody } from "./validate.ts";

type Links = Pick<MachineLinks, "of">;
type Resolve = (context: Context<SessionEnv>) => string;

const base = "/workspaces/:workspaceId/projects/:projectId/sessions";

export function isWorking(db: Database, threadId: string): boolean {
  const found = db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.threadId, threadId),
        inArray(run.status, ["running", "waiting"]),
      ),
    )
    .get();
  return found !== undefined;
}

export function assertSessionIdle(db: Database, threadId: string): void {
  if (isWorking(db, threadId)) {
    throw new AppError("SESSION_WORKING", "projects:errors.sessionWorking");
  }
}

/** Merges the session, ends it, and finishes its card (D-172, D-179). */
async function merged(
  db: Database,
  ids: { workspaceOf: Resolve },
  context: Context<
    SessionEnv,
    string,
    { out: { json: { dropBranch: boolean } } }
  >,
  input: {
    link: Parameters<typeof rememberSessionStats>[0];
    session: ProjectSession;
  },
): Promise<void> {
  const { link, session } = input;
  // A merge takes the folder away, under the feet of a turn at work in it.
  assertSessionIdle(db, session.threadId);
  await rememberSessionStats(link, session);
  await mergeSession(link, session, context.req.valid("json").dropBranch);
  endSession(db, session.id, "merged", new Date());
  forgetSessionChanges(session.projectId);
  finishSessionCard(db, {
    workspaceId: ids.workspaceOf(context),
    userId: context.var.userId,
    session,
  });
}

/** Resolution of a project and its active session, shared by the routes below. */
function sessionAccess(
  db: Database,
  links: Links | undefined,
  ids: { workspaceOf: Resolve; projectIdOf: Resolve },
) {
  const running = (context: Context<SessionEnv>) => {
    const projectId = ids.projectIdOf(context);
    requireRunning(db, projectId);
    return { projectId, link: projectLink(db, links, projectId) };
  };
  /** The session of the path, still at work: an ended one has no worktree left. */
  const named = (context: Context<SessionEnv>) => {
    const { projectId, link } = running(context);
    const session = sessionIn(
      db,
      projectId,
      context.req.param("sessionId") ?? "",
    );
    if (session.state !== "active") {
      throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
    }
    return { link, session };
  };
  return { running, named };
}

/** A project's sessions (D-172): list, open, review, merge, close. */
export function projectSessionRoutes(
  db: Database,
  links: Links | undefined,
  ids: { workspaceOf: Resolve; projectIdOf: Resolve },
) {
  const { running, named } = sessionAccess(db, links, ids);
  return new Hono<SessionEnv>()
    .get(base, (context) =>
      context.json({ sessions: sessionsOf(db, ids.projectIdOf(context)) }),
    )
    .post(base, jsonBody(createProjectSessionSchema), async (context) => {
      const { projectId, link } = running(context);
      const who = {
        userId: context.var.userId,
        workspaceId: ids.workspaceOf(context),
        projectId,
      };
      const created = await createSession(
        db,
        link,
        who,
        context.req.valid("json"),
      );
      forgetSessionChanges(projectId);
      return context.json(created, 201);
    })
    .get(`${base}/:sessionId/review`, async (context) => {
      const { link, session } = named(context);
      return context.json(await reviewSession(link, session));
    })
    .post(
      `${base}/:sessionId/merge`,
      jsonBody(endProjectSessionSchema),
      async (context) => {
        const { link, session } = named(context);
        await merged(db, ids, context, { link, session });
        return context.body(null, 204);
      },
    )
    .post(
      `${base}/:sessionId/close`,
      jsonBody(endProjectSessionSchema),
      async (context) => {
        const { link, session } = named(context);
        assertSessionIdle(db, session.threadId);
        await rememberSessionStats(link, session);
        if (session.branch !== null) {
          await dropSessionWorktree(
            link,
            session,
            context.req.valid("json").dropBranch,
          );
        }
        endSession(db, session.id, "closed", new Date());
        forgetSessionChanges(session.projectId);
        return context.body(null, 204);
      },
    );
}
