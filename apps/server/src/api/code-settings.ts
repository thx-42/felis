import {
  codeSettingsSchema,
  codeSettingsViewSchema,
  hasRight,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  codeSettingsOf,
  requireDefaultResponder,
  saveCodeSettings,
} from "../projects/code-settings.ts";
import { readRoleBook } from "../roles/role-book.ts";
import { requireRight } from "../roles/role-guard.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type CodeContext = Context<SessionEnv>;

/** The route's workspace, and whether the reader may change its code settings. */
function membership(db: Database, context: CodeContext) {
  const workspaceId = context.req.param("ws");
  if (!workspaceId) throw new AppError("NOT_FOUND", "api:errors.notFound");
  const { id } = requireMember(db, context.var.userId, workspaceId);
  const book = readRoleBook(db, workspaceId);
  return { workspaceId, canEdit: hasRight(book, id, "workspace") };
}

function codeView(db: Database, workspaceId: string, canEdit: boolean) {
  return codeSettingsViewSchema.parse({
    settings: codeSettingsOf(db, workspaceId),
    canEdit,
  });
}

/** A space's code settings: tools, branches, and the shortcuts it shows. */
export function codeSettingsRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/code-settings", (context) => {
      const { workspaceId, canEdit } = membership(db, context);
      return context.json(codeView(db, workspaceId, canEdit));
    })
    .put(
      "/workspaces/:ws/code-settings",
      jsonBody(codeSettingsSchema),
      (context) => {
        const { workspaceId } = membership(db, context);
        requireRight(db, context.var.userId, workspaceId, "workspace");
        const settings = context.req.valid("json");
        requireDefaultResponder(db, workspaceId, settings.defaultResponder);
        saveCodeSettings(db, workspaceId, settings);
        return context.json(codeView(db, workspaceId, true));
      },
    );
}
