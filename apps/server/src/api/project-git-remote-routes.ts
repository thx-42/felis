import { gitAccessDecisionSchema, gitAccessListSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { type GitAccess, gitKeyOf } from "../projects/git-access.ts";
import {
  type GitRemoteAction,
  gitRemote,
  gitRemoteTarget,
} from "../projects/project-git-remote.ts";
import { toProject } from "../projects/project-store.ts";
import { parseVaultRef } from "../vault/refs.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const git = "/workspaces/:workspaceId/projects/:projectId/git";
const actions: GitRemoteAction[] = ["fetch", "pull", "push"];

type Links = Pick<MachineLinks, "of">;
type ProjectIdOf = (context: Context<SessionEnv>) => string;

/** The name of the project's Git key in the vault, never its value. */
function keyNameOf(db: Database, projectId: string): string | null {
  const row = db.select().from(project).where(eq(project.id, projectId)).get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const ref = gitKeyOf(toProject(row));
  return ref === null ? null : parseVaultRef(ref);
}

/** The Git panel's network side: fetch, pull, push and the access asked by Git (D-154). */
export function projectGitRemoteRoutes(
  db: Database,
  links: Links | undefined,
  gitAccess: GitAccess | undefined,
  projectIdOf: ProjectIdOf,
) {
  const routes = new Hono<SessionEnv>()
    .get(`${git}/access`, (context) => {
      const projectId = projectIdOf(context);
      const keyName = keyNameOf(db, projectId);
      const asks = (gitAccess?.pending(projectId) ?? []).map((ask) => ({
        askId: ask.askId,
        host: ask.host,
        path: ask.path,
        command: ask.command,
        askedAt: ask.askedAt.toISOString(),
        keyName,
      }));
      return context.json(gitAccessListSchema.parse({ asks }));
    })
    .post(
      `${git}/access/:askId`,
      jsonBody(gitAccessDecisionSchema),
      async (context) => {
        const projectId = projectIdOf(context);
        if (!gitAccess) {
          throw new AppError("GIT_ASK_GONE", "projects:errors.gitAskGone");
        }
        const { allow } = context.req.valid("json");
        await gitAccess.decide(projectId, context.req.param("askId"), {
          allow,
          userId: context.var.userId,
        });
        return context.body(null, 204);
      },
    );
  for (const action of actions) {
    routes.post(`${git}/${action}`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const link = projectLink(db, links, projectId);
      const userId = context.var.userId;
      try {
        const remote = await gitRemoteTarget(db, link, projectId);
        if (remote !== null) {
          gitAccess?.preApprove({ projectId, userId, ...remote });
        }
        await gitRemote(link, projectId, action);
      } finally {
        gitAccess?.revokePreApprove(projectId, userId);
      }
      return context.json({ ok: true });
    });
  }
  return routes;
}
