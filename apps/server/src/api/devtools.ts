import { Hono } from "hono";
import { threadMember } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { threadTrace } from "../devtools/trace.ts";
import { requireAdmin } from "./machines.ts";
import type { SessionEnv } from "./session.ts";

/** A thread's devtools: a nightly's administrator only (D-276). */
export const devtoolsRoutes = (db: Database, version: string) =>
  new Hono<SessionEnv>()
    .use("/devtools/*", async (context, next) => {
      requireAdmin(db, context.var.userId);
      await next();
    })
    .get("/devtools/threads/:threadId", (context) => {
      const threadId = context.req.param("threadId");
      threadMember(db, context.var.userId, threadId);
      return context.json(threadTrace(db, threadId, version));
    });
