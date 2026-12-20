import {
  type MyPresence,
  presenceBeatSchema,
  presenceChangeSchema,
} from "@felis/shared";
import { Hono } from "hono";
import type { Computers } from "../computers/service.ts";
import type { Database } from "../db/database.ts";
import { choiceOf, type Presence } from "../presence/presence.ts";
import { agentStatuses, workspaceStatuses } from "../presence/statuses.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export function presenceRoutes(
  db: Database,
  presence: Presence,
  computers: Computers | undefined,
  reviewing?: (() => ReadonlySet<string>) | undefined,
) {
  const mine = (userId: string): MyPresence => ({
    choice: choiceOf(db, userId),
    status: presence.status(userId),
  });
  return new Hono<SessionEnv>()
    .post("/me/presence", jsonBody(presenceBeatSchema), (context) => {
      presence.beat(context.var.userId, context.req.valid("json").active);
      return context.json(mine(context.var.userId));
    })
    .put("/me/presence", jsonBody(presenceChangeSchema), (context) => {
      const { userId } = context.var;
      presence.choose(userId, context.req.valid("json").choice);
      presence.beat(userId, true);
      return context.json(mine(userId));
    })
    .get("/me/agent-statuses", async (context) =>
      context.json({
        statuses: await agentStatuses(
          { db, presence, computers, reviewing },
          context.var.userId,
        ),
      }),
    )
    .get("/workspaces/:ws/statuses", async (context) => {
      const workspaceId = context.req.param("ws");
      requireMember(db, context.var.userId, workspaceId);
      return context.json({
        statuses: await workspaceStatuses(
          { db, presence, computers, reviewing },
          workspaceId,
        ),
      });
    });
}
