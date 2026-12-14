import {
  googleCalendarStartedSchema,
  googleCalendarStartSchema,
  googleGmailStartSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import {
  createGoogleSignIns,
  googleCallbackPath,
} from "../proactive/google-calendar.ts";
import type { createVault } from "../vault/vault.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Deps = {
  db: Database;
  vault: ReturnType<typeof createVault>;
  origin: string;
  fetch?: typeof fetch | undefined;
};

/** The front sends one's own space on to one's own settings. */
function back(
  context: Context<SessionEnv>,
  result: string,
  workspaceId?: string,
) {
  const search = new URLSearchParams({ section: "sensors", google: result });
  const page = workspaceId ? `/w/${workspaceId}/settings` : "/settings";
  return context.redirect(`${page}?${search}`);
}

/** Connecting Google Calendar and Gmail with the human's own OAuth client (D-103). */
export function googleCalendarRoutes(deps: Deps) {
  const signIns = createGoogleSignIns(deps);
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:ws/sensors/google",
      jsonBody(googleCalendarStartSchema),
      (context) => {
        const workspaceId = context.req.param("ws");
        const userId = context.var.userId;
        requireMember(deps.db, userId, workspaceId);
        const input = context.req.valid("json");
        const url = signIns.start({
          ...input,
          service: "calendar",
          workspaceId,
          userId,
        });
        return context.json(googleCalendarStartedSchema.parse({ url }));
      },
    )
    .post(
      "/workspaces/:ws/sensors/gmail",
      jsonBody(googleGmailStartSchema),
      (context) => {
        const workspaceId = context.req.param("ws");
        const userId = context.var.userId;
        requireMember(deps.db, userId, workspaceId);
        const input = context.req.valid("json");
        const url = signIns.start({
          ...input,
          service: "gmail",
          workspaceId,
          userId,
        });
        return context.json(googleCalendarStartedSchema.parse({ url }));
      },
    )
    .get(googleCallbackPath.replace(/^\/api/, ""), async (context) => {
      let found: ReturnType<typeof signIns.take>;
      try {
        found = signIns.take(
          context.req.query("state") ?? "",
          context.var.userId,
        );
        requireMember(deps.db, context.var.userId, found.workspaceId);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        return back(context, "expired");
      }
      const code = context.req.query("code");
      if (!code) return back(context, "refused", found.workspaceId);
      try {
        await signIns.finish(found, code);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        return back(context, "refused", found.workspaceId);
      }
      return back(context, "connected", found.workspaceId);
    });
}
