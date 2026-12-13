import { answersOthersSchema, worksInSchema } from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { loadAgentForUser } from "../agents/create-agent.ts";
import { setWorksIn } from "../agents/work-places.ts";
import type { Database } from "../db/database.ts";
import { agent } from "../db/schema.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** What a personal agent's owner alone decides of it. */
export function personalAgentRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .put(
      "/agents/:id/answers-others",
      jsonBody(answersOthersSchema),
      (context) => {
        const row = loadAgentForUser(
          db,
          context.var.userId,
          context.req.param("id"),
        );
        db.update(agent)
          .set({ answersOthers: context.req.valid("json").answersOthers })
          .where(eq(agent.id, row.id))
          .run();
        return context.body(null, 204);
      },
    )
    .put("/agents/:id/works-in", jsonBody(worksInSchema), (context) => {
      const row = loadAgentForUser(
        db,
        context.var.userId,
        context.req.param("id"),
      );
      setWorksIn(db, row.id, context.req.valid("json").workspaceIds);
      return context.body(null, 204);
    });
}
