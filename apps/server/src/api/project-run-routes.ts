import {
  projectPortsSchema,
  projectProblemsSchema,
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
import { projectProblems } from "../projects/project-problems.ts";
import { recentFiles } from "../projects/project-recent.ts";
import { detectProjectCommand } from "../projects/project-run.ts";
import { readSetup } from "../projects/project-setup.ts";
import { projectTasks } from "../projects/project-tasks.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";

const base = "/workspaces/:workspaceId";

type Links = Pick<MachineLinks, "of">;
type ProjectIdOf = (context: Context<SessionEnv>) => string;

function ownCommands(db: Database, projectId: string) {
  const row = db
    .select({ run: project.runCommand, check: project.checkCommand })
    .from(project)
    .where(eq(project.id, projectId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return row;
}

/** « Lancer », the Problems and the Ports panels of the IDE (14b). */
export function projectRunRoutes(
  db: Database,
  links: Links | undefined,
  projectIdOf: ProjectIdOf,
) {
  return new Hono<SessionEnv>()
    .get(`${base}/projects/:projectId/run-command`, async (context) => {
      const projectId = projectIdOf(context);
      const own = ownCommands(db, projectId).run;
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
    .post(`${base}/projects/:projectId/problems`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const link = projectLink(db, links, projectId);
      const command =
        ownCommands(db, projectId).check ??
        (await detectProjectCommand(link, projectId, "check"));
      const read =
        command === null
          ? { command, problems: [], truncated: false, timedOut: false }
          : await projectProblems(link, projectId, command);
      return context.json(projectProblemsSchema.parse(read));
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
