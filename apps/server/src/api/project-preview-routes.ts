import { EDITOR_PORT, projectPreviewOpenSchema } from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { requestLocale } from "../i18n/request-locale.ts";
import type { MachineLinks } from "../machines/machine-links.ts";
import type { Preview } from "../preview/preview.ts";
import { projectOf } from "../projects/project-store.ts";
import { projectLink, requireRunning } from "./project-files-routes.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type ProjectIdOf = (context: Context<SessionEnv>) => string;
type WorkspaceOf = (context: Context<SessionEnv>) => string;

type Links = Pick<MachineLinks, "of">;

function requirePreview(preview: Preview | undefined): Preview {
  if (preview === undefined) {
    throw new AppError("MACHINE_OFFLINE", "projects:errors.machineOffline");
  }
  return preview;
}

/**
 * Opens, for this person, the preview of a port of a running project (D-170),
 * or its editor: code-server, started on demand behind the same relay (D-171).
 */
export function projectPreviewRoutes(
  deps: {
    db: Database;
    links: Links | undefined;
    preview: Preview | undefined;
  },
  ids: { workspaceOf: WorkspaceOf; projectIdOf: ProjectIdOf },
) {
  const { db } = deps;
  const open = (context: Context<SessionEnv>, port: number) => {
    const workspaceId = ids.workspaceOf(context);
    const projectId = ids.projectIdOf(context);
    const { machineId } = projectOf(db, workspaceId, projectId);
    return requirePreview(deps.preview).open({
      userId: context.var.userId,
      workspaceId,
      projectId,
      machineId,
      port,
    });
  };
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:workspaceId/projects/:projectId/preview",
      jsonBody(projectPreviewOpenSchema),
      (context) => {
        requirePreview(deps.preview);
        requireRunning(db, ids.projectIdOf(context));
        return context.json(open(context, context.req.valid("json").port));
      },
    )
    .post(
      "/workspaces/:workspaceId/projects/:projectId/editor",
      async (context) => {
        requirePreview(deps.preview);
        const projectId = ids.projectIdOf(context);
        requireRunning(db, projectId);
        const started = await projectLink(db, deps.links, projectId).request({
          type: "project.editor.start",
          projectId,
          locale: requestLocale(context),
        });
        if (started.installing) {
          return context.json({ installing: started.installing });
        }
        // In folder mode the editor listens on a port of its own, one per project.
        return context.json({
          ...open(context, started.port ?? EDITOR_PORT),
          ...(started.root !== undefined && { root: started.root }),
        });
      },
    );
}
