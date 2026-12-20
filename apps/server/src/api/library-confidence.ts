import { libraryConfidenceSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import { workspace } from "../db/schema.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { requireRight } from "../roles/role-guard.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export function confidenceRoutes(db: Database) {
  const path = "/workspaces/:ws/library/confidence";
  return new Hono<SessionEnv>()
    .use(path, async (context, next) => {
      requireRight(
        db,
        context.var.userId,
        context.req.param("ws"),
        "workspace",
      );
      await next();
    })
    .get(path, (context) => {
      return context.json({
        threshold: libraryThreshold(db, context.req.param("ws")),
      });
    })
    .put(path, jsonBody(libraryConfidenceSchema), (context) => {
      const { threshold } = context.req.valid("json");
      db.update(workspace)
        .set({ libraryConfidence: threshold })
        .where(eq(workspace.id, context.req.param("ws")))
        .run();
      return context.json({ threshold });
    });
}
