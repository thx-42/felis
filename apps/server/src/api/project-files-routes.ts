import {
  projectFileSchema,
  projectPathSchema,
  projectSearchSchema,
  projectTreeSchema,
  savedProjectFileSchema,
  saveProjectFileSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import {
  projectTree,
  readProjectFile,
  saveProjectFile,
} from "../projects/project-files.ts";
import { touchProject } from "../projects/project-life.ts";
import { searchProject } from "../projects/project-search.ts";
import { sessionLink } from "../projects/session-link.ts";
import type { SessionEnv } from "./session.ts";
import { sessionIn } from "./session-responder-routes.ts";
import { jsonBody } from "./validate.ts";

const base = "/workspaces/:workspaceId";

type Link = Pick<SpawnerLink, "request" | "connected">;
type Links = Pick<MachineLinks, "of">;
type ProjectIdOf = (context: Context<SessionEnv>) => string;

/** The link of the project's machine; a machine without one is offline. */
export function projectLink(
  db: Database,
  links: Links | undefined,
  projectId: string,
): Link {
  if (!links) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  const row = db
    .select({ machineId: project.machineId })
    .from(project)
    .where(eq(project.id, projectId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const link = links.of(row.machineId);
  if (!link.connected()) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  return link;
}

function pathOf(context: Context<SessionEnv>): string {
  const parsed = projectPathSchema.safeParse(context.req.query("path"));
  if (!parsed.success) {
    throw new AppError("INVALID_REQUEST", "projects:errors.invalidPath");
  }
  return parsed.data;
}

/** Files live in the container: the project must be running, and any access is activity. */
export function requireRunning(db: Database, projectId: string): void {
  const row = db
    .select({ state: project.state })
    .from(project)
    .where(eq(project.id, projectId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  if (row.state !== "running") {
    throw new AppError("PROJECT_NOT_RUNNING", "projects:errors.notRunning");
  }
  touchProject(db, projectId);
}

/** The IDE's files: the tree, one file, and a save merged with concurrent changes (D-140). */
export function projectFileRoutes(
  db: Database,
  links: Links | undefined,
  projectIdOf: ProjectIdOf,
) {
  /** A session's own folder when `?session=` names an active one, else the project's. */
  const linkOf = (context: Context<SessionEnv>, projectId: string) => {
    const sessionId = context.req.query("session");
    const base = projectLink(db, links, projectId);
    if (sessionId === undefined || sessionId === "") return base;
    const session = sessionIn(db, projectId, sessionId);
    if (session.state !== "active") {
      throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
    }
    return sessionLink(base, session.path);
  };
  return new Hono<SessionEnv>()
    .get(`${base}/projects/:projectId/files`, async (context) => {
      const projectId = projectIdOf(context);
      requireRunning(db, projectId);
      const tree = await projectTree(linkOf(context, projectId), projectId);
      return context.json(projectTreeSchema.parse(tree));
    })
    .get(`${base}/projects/:projectId/files/content`, async (context) => {
      const projectId = projectIdOf(context);
      const path = pathOf(context);
      requireRunning(db, projectId);
      const file = await readProjectFile(
        linkOf(context, projectId),
        projectId,
        path,
        context.req.param("workspaceId") ?? "",
      );
      return context.json(projectFileSchema.parse(file));
    })
    .get(`${base}/projects/:projectId/search`, async (context) => {
      const projectId = projectIdOf(context);
      const query = context.req.query("q") ?? "";
      requireRunning(db, projectId);
      const found = await searchProject(
        projectLink(db, links, projectId),
        projectId,
        query,
        {
          caseSensitive: context.req.query("case") === "1",
          regex: context.req.query("regex") === "1",
        },
      );
      return context.json(projectSearchSchema.parse(found));
    })
    .put(
      `${base}/projects/:projectId/files/content`,
      jsonBody(saveProjectFileSchema),
      async (context) => {
        const projectId = projectIdOf(context);
        const path = pathOf(context);
        requireRunning(db, projectId);
        const saved = await saveProjectFile(
          projectLink(db, links, projectId),
          projectId,
          path,
          context.req.valid("json"),
          context.req.param("workspaceId") ?? "",
        );
        return context.json(savedProjectFileSchema.parse(saved));
      },
    );
}
