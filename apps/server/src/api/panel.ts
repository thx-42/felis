import {
  accountLimitsSchema,
  activitySchema,
  panelQuerySchema,
  panelSchema,
} from "@felis/shared";
import { Hono } from "hono";
import { AppError } from "../errors.ts";
import { activity } from "../panel/activity.ts";
import { createLimitsReader, type LimitsDeps } from "../panel/limits.ts";
import { readPanel } from "../panel/panel.ts";
import type { SessionEnv } from "./session.ts";

/** The Mac's menu-bar panel: what waits for the reader, what runs, what is left. */
export function panelRoutes(deps: LimitsDeps) {
  const limitsOf = createLimitsReader(deps);
  return new Hono<SessionEnv>()
    .get("/panel/activity", async (c) =>
      c.json(activitySchema.parse(await activity(deps.db, c.var.userId))),
    )
    .get("/panel", async (context) => {
      const query = panelQuerySchema.safeParse(context.req.query());
      if (!query.success) {
        throw new AppError("INVALID_REQUEST", "api:errors.agendaRange");
      }
      const panel = await readPanel(
        deps.db,
        context.var.userId,
        new Date(query.data.since),
      );
      return context.json(panelSchema.parse(panel));
    })
    .get("/panel/limits", async (context) => {
      const accounts = await limitsOf(context.var.userId);
      return context.json(accountLimitsSchema.parse({ accounts }));
    });
}
