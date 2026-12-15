import {
  gitDiffLinesSchema,
  sessionCommitSchema,
  sessionDiffSchema,
  sessionDiffScopeSchema,
  sessionPullRequestSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import type { GitAccess } from "../projects/git-access.ts";
import { GIT, runGitOrFail } from "../projects/project-git-exec.ts";
import { gitRemote, gitRemoteTarget } from "../projects/project-git-remote.ts";
import { gitCommit } from "../projects/project-git-write.ts";
import {
  type DiffTarget,
  sessionDiffFiles,
  sessionDiffLines,
  sessionPullRequestUrl,
} from "../projects/session-diff.ts";
import { sessionLink } from "../projects/session-link.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";
import { sessionIn } from "./session-responder-routes.ts";
import { jsonBody } from "./validate.ts";

type Resolve = (context: Context<SessionEnv>) => string;

const base = "/workspaces/:workspaceId/projects/:projectId/sessions/:sessionId";

function targetOf(context: Context<SessionEnv>): DiffTarget {
  const scope = sessionDiffScopeSchema.safeParse(context.req.query("scope"));
  const n = Number(context.req.query("n") ?? "1");
  if (!scope.success || !Number.isSafeInteger(n) || n < 1) {
    throw new AppError("INVALID_REQUEST", "projects:errors.diffScope");
  }
  return { scope: scope.data, n };
}

/** Reviewing a session (D-178): its diff by scope, commit, push, and the pull request. */
export function sessionReviewRoutes(
  db: Database,
  links: Pick<MachineLinks, "of"> | undefined,
  gitAccess: GitAccess | undefined,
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
    if (session.state !== "active") {
      throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
    }
    return {
      session,
      link: sessionLink(projectLink(db, links, projectId), session.path),
    };
  };
  return new Hono<SessionEnv>()
    .get(`${base}/diff`, async (context) => {
      const { session, link } = target(context);
      const files = await sessionDiffFiles(link, session, targetOf(context));
      return context.json(sessionDiffSchema.parse({ files }));
    })
    .get(`${base}/diff/lines`, async (context) => {
      const { session, link } = target(context);
      const path = context.req.query("path") ?? "";
      const start = Number(context.req.query("start") ?? "0");
      if (path === "" || !Number.isSafeInteger(start) || start < 0) {
        throw new AppError("INVALID_REQUEST", "projects:errors.diffStart");
      }
      const lines = await sessionDiffLines(link, session, {
        ...targetOf(context),
        path,
        start,
      });
      return context.json(gitDiffLinesSchema.parse(lines));
    })
    .post(`${base}/commit`, jsonBody(sessionCommitSchema), async (context) => {
      const { session, link } = target(context);
      await runGitOrFail(link, session.projectId, `${GIT} add -A`);
      const made = await gitCommit(
        link,
        session.projectId,
        context.req.valid("json").message,
      );
      return context.json(made, 201);
    })
    .post(`${base}/push`, async (context) => {
      const { session, link } = target(context);
      const userId = context.var.userId;
      try {
        const remote = await gitRemoteTarget(db, link, session.projectId);
        if (remote !== null) {
          gitAccess?.preApprove({
            projectId: session.projectId,
            userId,
            ...remote,
          });
        }
        await gitRemote(link, session.projectId, "push");
      } finally {
        gitAccess?.revokePreApprove(session.projectId, userId);
      }
      return context.json({ ok: true });
    })
    .get(`${base}/pull-request`, async (context) => {
      const { session, link } = target(context);
      const url = await sessionPullRequestUrl(link, session);
      return context.json(sessionPullRequestSchema.parse({ url }));
    });
}
