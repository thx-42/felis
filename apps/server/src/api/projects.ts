import {
  createProjectSchema,
  deleteProjectSchema,
  projectSampleRangeSchema,
  updateProjectSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import type { MachineInstallDeps } from "../machines/install-on-machine.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import {
  type BoatDeps,
  deleteBoatProject,
  stopBoat,
} from "../machines/vm/boat-project.ts";
import type { Preview } from "../preview/preview.ts";
import type { GitAccess } from "../projects/git-access.ts";
import { projectActivity } from "../projects/project-activity.ts";
import type { ProjectAgents } from "../projects/project-agents.ts";
import {
  archiveBoatProject,
  archiveProject,
  deleteProject,
  restoreProject,
} from "../projects/project-life.ts";
import { stopProject } from "../projects/project-power.ts";
import { samplesOf } from "../projects/project-sample.ts";
import {
  createProject,
  projectOf,
  projectsOf,
  updateProject,
} from "../projects/project-store.ts";
import type { Pricing } from "../providers/pricing.ts";
import type { RunService } from "../runs/service.ts";
import type { createVault } from "../vault/vault.ts";
import { projectAgentRoutes } from "./project-agent-routes.ts";
import { projectCardRoutes } from "./project-card.ts";
import { projectFileRoutes, projectLink } from "./project-files-routes.ts";
import { projectGitRemoteRoutes } from "./project-git-remote-routes.ts";
import { projectGitRoutes } from "./project-git-routes.ts";
import { projectPreviewRoutes } from "./project-preview-routes.ts";
import { projectRunRoutes } from "./project-run-routes.ts";
import { projectSessionRoutes } from "./project-session-routes.ts";
import {
  type PowerDeps,
  powerDepsOf,
  startForPerson,
} from "./project-start.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { sessionChangesRoutes } from "./session-changes-routes.ts";
import { sessionSideRoutes } from "./session-side-routes.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:workspaceId";

type Links = Pick<MachineLinks, "of">;
type WorkspaceOf = (context: Context<SessionEnv>) => string;
type ProjectIdOf = (context: Context<SessionEnv>) => string;

function workspaceResolver(db: Database): WorkspaceOf {
  return (context) => {
    const workspaceId = context.req.param("workspaceId");
    if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
    return requireMember(db, context.var.userId, workspaceId).workspaceId;
  };
}

function projectResolver(db: Database, workspaceOf: WorkspaceOf): ProjectIdOf {
  return (context) => {
    const projectId = context.req.param("projectId");
    if (!projectId) throw new AppError("NOT_FOUND", "api:errors.notFound");
    projectOf(db, workspaceOf(context), projectId);
    return projectId;
  };
}

/** Archiving, restoring and deleting a project (D-137). */
function lifeRoutes(
  db: Database,
  links: Links | undefined,
  projectIdOf: ProjectIdOf,
  boat: BoatDeps | undefined,
) {
  return new Hono<SessionEnv>()
    .post(`${base}/projects/:projectId/archive`, async (context) => {
      const projectId = projectIdOf(context);
      // On boat, the stopped VM keeps the files: no spawner needed.
      const onBoat =
        boat && (await archiveBoatProject(boat, projectId, context.var.userId));
      if (onBoat) return context.json({ project: onBoat });
      return context.json({
        project: await archiveProject(
          db,
          projectLink(db, links, projectId),
          projectId,
        ),
      });
    })
    .post(`${base}/projects/:projectId/restore`, (context) => {
      const projectId = projectIdOf(context);
      return context.json({ project: restoreProject(db, projectId) });
    })
    .delete(
      `${base}/projects/:projectId`,
      jsonBody(deleteProjectSchema),
      async (context) => {
        const projectId = projectIdOf(context);
        const { confirm } = context.req.valid("json");
        const userId = context.var.userId;
        // On boat, deleting the VM deletes everything: no spawner needed.
        if (
          boat &&
          (await deleteBoatProject(boat, { projectId, confirm, userId }))
        ) {
          return context.body(null, 204);
        }
        await deleteProject(
          db,
          projectLink(db, links, projectId),
          projectId,
          confirm,
        );
        return context.body(null, 204);
      },
    );
}

/** A project in figures: readings of its machine, and its days. */
function statsRoutes(
  db: Database,
  links: Links | undefined,
  ids: { workspaceOf: WorkspaceOf; projectIdOf: ProjectIdOf },
) {
  const { workspaceOf, projectIdOf } = ids;
  return new Hono<SessionEnv>()
    .get(`${base}/projects/:projectId/samples`, (context) => {
      const range = projectSampleRangeSchema
        .catch("1h")
        .parse(context.req.query("range"));
      const samples = samplesOf(db, projectIdOf(context), range, new Date());
      return context.json({ samples });
    })
    .get(`${base}/projects/:projectId/activity`, async (context) => {
      const projectId = projectIdOf(context);
      // Reading Git must not count as use: an idle project still stops.
      const row = projectOf(db, workspaceOf(context), projectId);
      const link =
        row.state === "running" && links ? links.of(row.machineId) : undefined;
      const now = new Date();
      return context.json(await projectActivity(db, { projectId, link, now }));
    });
}

/** Starting and stopping a project; on boat, its VM with it (D-149). */
function powerRoutes(
  deps: PowerDeps,
  workspaceOf: WorkspaceOf,
  projectIdOf: ProjectIdOf,
) {
  const { db, links, boat } = deps;
  return new Hono<SessionEnv>()
    .post(`${base}/projects/:projectId/start`, async (context) => {
      const project = await startForPerson(deps, {
        workspaceId: workspaceOf(context),
        userId: context.var.userId,
        projectId: projectIdOf(context),
      });
      return context.json({ project });
    })
    .post(`${base}/projects/:projectId/stop`, async (context) => {
      const projectId = projectIdOf(context);
      const stopped = await stopProject(
        db,
        projectLink(db, links, projectId),
        projectId,
      );
      // Then the boat VM: boat keeps its disk and stops billing (D-136).
      if (boat) await stopBoat(boat, stopped.machineId, context.var.userId);
      return context.json({ project: stopped });
    });
}

/** A workspace's projects: repositories and their future environments (14a). */
export function projectRoutes(deps: {
  db: Database;
  vault: ReturnType<typeof createVault>;
  links?: Links | undefined;
  /** Bringing up a project's boat VM: install, tunnel and provider options. */
  machineInstall?: MachineInstallDeps | undefined;
  gitAccess?: GitAccess | undefined;
  projectAgents?: ProjectAgents | undefined;
  logger?: Logger | undefined;
  /** Tells an agent that the project it proposed is ready. */
  runs: RunService;
  /** A project's pages, on their own origin (D-170). */
  preview?: Preview | undefined;
  pricing?: Pricing | undefined;
}) {
  const { db, links, gitAccess, projectAgents } = deps;
  const power = powerDepsOf(deps);
  const workspaceOf = workspaceResolver(db);
  const projectIdOf = projectResolver(db, workspaceOf);
  return new Hono<SessionEnv>()
    .get(`${base}/projects`, (context) =>
      context.json({ projects: projectsOf(db, workspaceOf(context)) }),
    )
    .post(`${base}/projects`, jsonBody(createProjectSchema), (context) => {
      const workspaceId = workspaceOf(context);
      const created = createProject(db, workspaceId, context.req.valid("json"));
      return context.json(created, 201);
    })
    .get(`${base}/projects/:projectId`, (context) =>
      context.json(
        projectOf(db, workspaceOf(context), context.req.param("projectId")),
      ),
    )
    .patch(
      `${base}/projects/:projectId`,
      jsonBody(updateProjectSchema),
      (context) => {
        const workspaceId = workspaceOf(context);
        const updated = updateProject(
          db,
          workspaceId,
          context.req.param("projectId"),
          context.req.valid("json"),
        );
        return context.json(updated);
      },
    )
    .route("/", powerRoutes(power, workspaceOf, projectIdOf))
    .route("/", lifeRoutes(db, links, projectIdOf, power.boat))
    .route("/", statsRoutes(db, links, { workspaceOf, projectIdOf }))
    .route("/", projectFileRoutes(db, links, projectIdOf))
    .route("/", projectGitRoutes(db, links, projectIdOf))
    .route("/", projectRunRoutes(db, links, projectIdOf))
    .route(
      "/",
      projectPreviewRoutes(
        { db, links, preview: deps.preview },
        { workspaceOf, projectIdOf },
      ),
    )
    .route("/", projectGitRemoteRoutes(db, links, gitAccess, projectIdOf))
    .route("/", projectAgentRoutes(db, projectAgents, projectIdOf))
    .route("/", projectSessionRoutes(db, links, { workspaceOf, projectIdOf }))
    .route("/", sessionChangesRoutes(db, links, deps.pricing, { projectIdOf }))
    .route(
      "/",
      sessionSideRoutes(db, links, gitAccess, { workspaceOf, projectIdOf }),
    )
    .route("/", projectCardRoutes({ ...power, runs: deps.runs }));
}
