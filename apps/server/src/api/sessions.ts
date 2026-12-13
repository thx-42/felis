import { sessionSummarySchema, sessionsSchema } from "@felis/shared";
import { Hono } from "hono";
import { z } from "zod";
import { listSessions } from "../chat/sessions.ts";
import { summarizeSession } from "../chat/summarize.ts";
import { threadMember } from "../chat/threads.ts";
import type { RunService } from "../runs/service.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import type { SessionEnv } from "./session.ts";

const searchSchema = z.object({
  q: z.string().max(200).optional(),
  channel: z.string().min(1).optional(),
});

/** The conversations to go back to, and what each came to (D-215). */
export function sessionRoutes(deps: ToollessDeps, runs: RunService) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/sessions", (context) => {
      const { q, channel } = searchSchema.parse(context.req.query());
      const sessions = listSessions(
        deps.db,
        context.var.userId,
        context.req.param("ws"),
        { query: q, channelId: channel },
      );
      return context.json(sessionsSchema.parse({ sessions }));
    })
    .post("/threads/:id/summary", async (context) => {
      const { userId } = context.var;
      const threadId = context.req.param("id");
      const summary = await summarizeSession(
        deps,
        userId,
        threadId,
        context.req.raw.signal,
      );
      const { workspaceId } = threadMember(deps.db, userId, threadId);
      runs.signals.notify(workspaceId);
      return context.json(sessionSummarySchema.parse(summary));
    });
}
