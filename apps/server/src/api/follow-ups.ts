import { followUpDecideSchema, followUpSchema, z } from "@felis/shared";
import { Hono } from "hono";
import type { Masker } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { decideFollowUp } from "../follow-ups/decide.ts";
import { findFollowUp, listProposedFollowUps } from "../follow-ups/store.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** Today's follow-ups for one person: what to do after a read document (D-303). */
export function followUpRoutes(db: Database, runs: RunService, masker: Masker) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/follow-ups", (context) => {
      const workspaceId = context.req.param("ws") ?? "";
      const member = requireMember(db, context.var.userId, workspaceId);
      const list = listProposedFollowUps(db, workspaceId, member.id);
      return context.json(z.array(followUpSchema).parse(list));
    })
    .post(
      "/follow-ups/:id/decide",
      jsonBody(followUpDecideSchema),
      (context) => {
        const row = findFollowUp(db, context.req.param("id") ?? "");
        if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
        const member = requireMember(db, context.var.userId, row.workspaceId);
        if (member.id !== row.forMemberId) {
          throw new AppError("NOT_FOUND", "api:errors.notFound");
        }
        const updated = decideFollowUp(
          { db, runs, masker },
          row,
          { id: member.id, userId: member.userId },
          context.req.valid("json"),
        );
        return context.json(followUpSchema.parse(updated));
      },
    );
}
