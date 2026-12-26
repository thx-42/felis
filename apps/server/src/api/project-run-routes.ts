import {
  projectPortsSchema,
  projectRecentFilesSchema,
  projectRunCommandSchema,
  projectSetupSchema,
  projectTasksSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { projectPorts } from "../projects/project-ports.ts";
import { recentFiles } from "../projects/project-recent.ts";
import { detectProjectCommand } from "../projects/project-run.ts";
import { readSetup } from "../projects/project-setup.ts";
import { projectTasks } from "../projects/project-tasks.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";

const base = "/workspaces/:workspaceId";

type Links = Pick<MachineLinks, "of">;
type ProjectIdOf = (context: Context<SessionEnv>) => string;

function ownRunCommand(db: Database, projectId: string) {
  const row = db
    .select({ run: project.runCommand })
    .from(project)
    .where(eq(project.id, projectId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row.run;
}

/** « Lancer » and the Ports panel of a project (14b). */
export function projectRunRoutes(
  db: Database,
  links: Links | undefined,
  projectIdOf: ProjectIdOf,
) {
  return new Hono<SessionEnv>()
    .get(`${base}/projects/:projectId/run-command`, async (context) => {
      const projectId = projectIdOf(context);
      const own = ownRunCommand(db, projectId);
      if (own !== null) {
        return context.json(
          projectRunCommandSchema.parse({ command: own, detected: false }),
        );
      }
      requireRunning(db, projectId);
      const command = await detectProjectCommand(
        projectLink(db, links, projectId),
        projectId,
      );
      return context.json(
        projectRunCommandSchema.parse({ command, detected: true }),
      );
    })
    .get(`${base}/projects/:projectId/tasks`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const tasks = await projectTasks(
        projectLink(db, links, projectId),
        projectId,
      );
      return context.json(projectTasksSchema.parse({ tasks }));
    })
    .get(`${base}/projects/:projectId/ports`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const ports = await projectPorts(
        projectLink(db, links, projectId),
        projectId,
      );
      return context.json(projectPortsSchema.parse({ ports }));
    })
    .get(`${base}/projects/:projectId/recent-files`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const files = await recentFiles(
        projectLink(db, links, projectId),
        projectId,
      );
      return context.json(projectRecentFilesSchema.parse({ files }));
    })
    .get(`${base}/projects/:projectId/setup`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const setup = await readSetup(
        projectLink(db, links, projectId),
        projectId,
      );
      return context.json(projectSetupSchema.parse(setup));
    });
}
