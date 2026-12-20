import { applyIdleReviewSchema, declineIdleReviewSchema } from "@felis/shared";
import { Hono } from "hono";
import {
  applyIdleReview,
  declineIdleReview,
} from "../agents/apply-idle-review.ts";
import type { Database } from "../db/database.ts";
import type { RunService } from "../runs/service.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** A human's answer to an idle-review proposal card (D-294). */
export function idleReviewRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .post(
      "/agents/:id/idle-review",
      jsonBody(applyIdleReviewSchema),
      async (context) => {
        const detail = await applyIdleReview(
          db,
          context.var.userId,
          context.req.param("id"),
          context.req.valid("json"),
        );
        runs.signals.notify(detail.workspaceId);
        return context.json(detail);
      },
    )
    .post(
      "/agents/:id/idle-review/decline",
      jsonBody(declineIdleReviewSchema),
      (context) => {
        const { workspaceId } = declineIdleReview(
          db,
          context.var.userId,
          context.req.param("id"),
          context.req.valid("json"),
        );
        runs.signals.notify(workspaceId);
        return context.body(null, 204);
      },
    );
}
