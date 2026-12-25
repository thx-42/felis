import { projectSessionChangesSchema, type SessionChange } from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import { projectSessionChanges } from "../projects/session-changes.ts";
import type { Pricing } from "../providers/pricing.ts";
import { projectLink } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";

type Resolve = (context: Context<SessionEnv>) => string;

/** Every conversation's changes for a project, in one grouped answer. */
export function sessionChangesRoutes(
  db: Database,
  links: Pick<MachineLinks, "of"> | undefined,
  pricing: Pricing | undefined,
  ids: { projectIdOf: Resolve },
) {
  return new Hono<SessionEnv>().get(
    "/workspaces/:workspaceId/projects/:projectId/sessions/changes",
    async (context) => {
      // The resolver checks the workspace membership like every project route.
      const projectId = ids.projectIdOf(context);
      const row = db
        .select({ state: project.state })
        .from(project)
        .where(eq(project.id, projectId))
        .get();
      if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
      let link: ReturnType<typeof projectLink> | null = null;
      if (row.state === "running") {
        try {
          link = projectLink(db, links, projectId);
        } catch (error) {
          // An offline machine still lists durations, without Git readings.
          if (
            !(error instanceof AppError && error.code === "MACHINE_OFFLINE")
          ) {
            throw error;
          }
        }
      }
      const changes: SessionChange[] = await projectSessionChanges(
        db,
        pricing,
        link,
        projectId,
      );
      return context.json(projectSessionChangesSchema.parse({ changes }));
    },
  );
}
