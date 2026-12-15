import {
  autoUpdateSchema,
  installUpdateSchema,
  instanceUpdateSchema,
  updateChannelSchema,
} from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import type { Updates } from "../updates/service.ts";
import { requireAdmin } from "./machines.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** felis's own updates, the administrator's alone (D-237). */
export function updateRoutes(db: Database, updates: Updates) {
  const answer = async (context: Context<SessionEnv>) =>
    context.json(
      instanceUpdateSchema.parse(await updates.stateFor(context.var.userId)),
    );
  return new Hono<SessionEnv>()
    .use("/updates/*", async (context, next) => {
      requireAdmin(db, context.var.userId);
      await next();
    })
    .get("/updates", answer)
    .post("/updates/check", async (context) => {
      await updates.check();
      return answer(context);
    })
    .post(
      "/updates/install",
      jsonBody(installUpdateSchema),
      async (context) => {
        await updates.install(context.req.valid("json").when);
        return answer(context);
      },
    )
    .delete("/updates/install", async (context) => {
      updates.cancel();
      return answer(context);
    })
    .put("/updates/auto", jsonBody(autoUpdateSchema), async (context) => {
      await updates.setAuto(context.req.valid("json").auto);
      return answer(context);
    })
    .put("/updates/channel", jsonBody(updateChannelSchema), async (context) => {
      await updates.setChannel(context.req.valid("json").channel);
      return answer(context);
    })
    .delete("/updates/outcome", async (context) => {
      await updates.dismiss();
      return answer(context);
    });
}
