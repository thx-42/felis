import { memoriesSchema, saveMemorySchema } from "@felis/shared";
import { type Context, Hono } from "hono";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { budgets, injected } from "../memory/memory-block.ts";
import {
  addPersonalMemory,
  forgetPersonalMemory,
  listPersonalMemories,
  personalHome,
  updatePersonalMemory,
} from "../memory/personal-memory.ts";
import { memoryView } from "./memory.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type AgentMemoryContext = Context<SessionEnv>;

function param(context: AgentMemoryContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

/** A personal agent's own portable memories, independent of any workspace (D-285). */
export function agentMemoryRoutes(db: Database) {
  return new Hono<SessionEnv>()
    .get("/agents/:id/memories", (context) => {
      const home = personalHome(db, context.var.userId, param(context, "id"));
      const now = new Date();
      const rows = listPersonalMemories(db, home);
      const locale = workspaceLocale(db, home.homeWorkspaceId);
      const { kept, used } = injected(rows, budgets.own, now, locale);
      const ids = new Set(kept.map((row) => row.id));
      return context.json(
        memoriesSchema.parse({
          memories: rows.map((row) => memoryView(row, ids, now)),
          usedTokens: used,
          budgetTokens: budgets.own,
        }),
      );
    })
    .post("/agents/:id/memories", jsonBody(saveMemorySchema), (context) => {
      const home = personalHome(db, context.var.userId, param(context, "id"));
      const row = addPersonalMemory(db, home, context.req.valid("json"));
      return context.json(memoryView(row, new Set(), new Date()), 201);
    })
    .put(
      "/agents/:id/memories/:memoryId",
      jsonBody(saveMemorySchema),
      (context) => {
        const home = personalHome(db, context.var.userId, param(context, "id"));
        const row = updatePersonalMemory(
          db,
          home,
          param(context, "memoryId"),
          context.req.valid("json"),
        );
        return context.json(memoryView(row, new Set(), new Date()), 200);
      },
    )
    .delete("/agents/:id/memories/:memoryId", (context) => {
      const home = personalHome(db, context.var.userId, param(context, "id"));
      forgetPersonalMemory(db, home, param(context, "memoryId"));
      return context.body(null, 204);
    });
}
