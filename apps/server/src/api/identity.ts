import { adoptSchema, applyProfileSchema, birthSchema } from "@felis/shared";
import { Hono } from "hono";
import { adoptAgent } from "../agents/adopt.ts";
import { applyProfile } from "../agents/apply-profile.ts";
import { giveBirth } from "../agents/birth.ts";
import { discardNewborn } from "../agents/discard.ts";
import { offerFirstWorkspace } from "../agents/first-workspace.ts";
import type { Database } from "../db/database.ts";
import type { RunService } from "../runs/service.ts";
import { agentDetail } from "./agents.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** An agent born in a conversation, and the identity its human then accepts. */
export function identityRoutes(
  db: Database,
  dataDir: string,
  runs: RunService,
) {
  return new Hono<SessionEnv>()
    .post(
      "/workspaces/:ws/agents/birth",
      jsonBody(birthSchema),
      async (context) => {
        const workspaceId = context.req.param("ws");
        requireMember(db, context.var.userId, workspaceId);
        const born = await giveBirth(db, dataDir, {
          userId: context.var.userId,
          workspaceId,
          ...context.req.valid("json"),
        });
        runs.respond(born.threadId);
        return context.json(born, 201);
      },
    )
    .post(
      "/workspaces/:ws/agents/adopt",
      jsonBody(adoptSchema),
      async (context) => {
        const workspaceId = context.req.param("ws");
        const { userId } = context.var;
        requireMember(db, userId, workspaceId);
        const adopted = await adoptAgent(db, dataDir, {
          ...context.req.valid("json"),
          userId,
          workspaceId,
        });
        runs.signals.notify(workspaceId);
        return context.json(adopted, 201);
      },
    )
    .delete("/agents/:id/birth", async (context) => {
      await discardNewborn(
        db,
        runs,
        context.var.userId,
        context.req.param("id"),
        dataDir,
      );
      return context.body(null, 204);
    })
    .post(
      "/agents/:id/profile",
      jsonBody(applyProfileSchema),
      async (context) => {
        const agentId = context.req.param("id");
        const input = context.req.valid("json");
        const applied = await applyProfile(db, dataDir, {
          userId: context.var.userId,
          agentId,
          ...input,
        });
        if (applied.wasNascent) {
          offerFirstWorkspace(db, {
            userId: context.var.userId,
            agentId,
            messageId: input.messageId,
          });
        }
        // The first agent introduces itself in #general once it has a name.
        for (const threadId of applied.threadsToGreet) runs.respond(threadId);
        return context.json(await agentDetail(db, context.var.userId, agentId));
      },
    );
}
