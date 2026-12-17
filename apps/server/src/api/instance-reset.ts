import { instanceResetSchema } from "@felis/shared";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import type { InstanceReset } from "../instance/reset.ts";
import { requireAdmin } from "./machines.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** Erases the whole instance: a nightly's, by its administrator only. */
export const instanceResetRoutes = (db: Database, reset: InstanceReset) =>
  new Hono<SessionEnv>()
    .use("/instance/reset", async (context, next) => {
      requireAdmin(db, context.var.userId);
      await next();
    })
    .post("/instance/reset", jsonBody(instanceResetSchema), (context) => {
      reset.start();
      return context.body(null, 202);
    });
