import { relaySettingsSchema } from "@felis/shared";
import { Hono } from "hono";
import type { Database } from "../db/database.ts";
import type { Relay } from "../relay/relay.ts";
import { requireAdmin } from "./machines.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** How phones reach this instance: its administrator's choice (D-416). */
export const relayRoutes = (db: Database, relay: Relay) =>
  new Hono<SessionEnv>()
    .use("/instance/relay", async (context, next) => {
      requireAdmin(db, context.var.userId);
      await next();
    })
    .get("/instance/relay", (context) => context.json(relay.state()))
    .put("/instance/relay", jsonBody(relaySettingsSchema), async (context) => {
      await relay.configure(context.req.valid("json"));
      return context.json(relay.state());
    });
