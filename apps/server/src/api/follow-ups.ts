import { followUpDecideSchema, followUpSchema, z } from "@felis/shared";
import { Hono } from "hono";
import type { Logger } from "pino";
import { AppError } from "../errors.ts";
import { decideFollowUp } from "../follow-ups/decide.ts";
import { writeDraft } from "../follow-ups/draft.ts";
import {
  findFollowUp,
  listProposedFollowUps,
  toFollowUpView,
} from "../follow-ups/store.ts";
import type { RunService } from "../runs/service.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** Today's follow-ups for one person: what to do after a read document (D-303). */
export function followUpRoutes(
  deps: ToollessDeps & { runs: RunService; logger?: Logger | undefined },
) {
  const { db, runs, vault: masker, logger } = deps;
  /** Only the person it is for sees it, whoever else reads the file. */
  const mine = (id: string, userId: string) => {
    const row = findFollowUp(db, id);
    if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
    const member = requireMember(db, userId, row.workspaceId);
    if (member.id !== row.forMemberId) {
      throw new AppError("NOT_FOUND", "api:errors.notFound");
    }
    return { row, member };
  };
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/follow-ups", (context) => {
      const workspaceId = context.req.param("ws") ?? "";
      const member = requireMember(db, context.var.userId, workspaceId);
      const list = listProposedFollowUps(db, workspaceId, member.id);
      return context.json(z.array(followUpSchema).parse(list));
    })
    .post("/follow-ups/:id/draft", async (context) => {
      const { userId } = context.var;
      const { row } = mine(context.req.param("id") ?? "", userId);
      if (row.status !== "proposed") {
        throw new AppError(
          "ALREADY_DECIDED",
          "followups:errors.alreadyDecided",
        );
      }
      if (row.draft !== null) return context.json(toFollowUpView(row));
      try {
        return context.json(
          toFollowUpView(await writeDraft(deps, row, userId)),
        );
      } catch (error) {
        if (error instanceof AppError) throw error;
        logger?.warn({ err: error, followUpId: row.id }, "draft failed");
        throw new AppError("INTERNAL", "followups:errors.draftFailed", {
          cause: error,
        });
      }
    })
    .post(
      "/follow-ups/:id/decide",
      jsonBody(followUpDecideSchema),
      (context) => {
        const { row, member } = mine(
          context.req.param("id") ?? "",
          context.var.userId,
        );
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
