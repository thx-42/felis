import {
  devtoolsReplayInputSchema,
  devtoolsReplayOptionsSchema,
  devtoolsReplayResultSchema,
} from "@felis/shared";
import { Hono } from "hono";
import { threadPlace } from "../chat/access.ts";
import { threadMember } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import type { LiveHub } from "../devtools/live.ts";
import { replayStep } from "../devtools/replay-run.ts";
import { loadRecordedStep, replayPieces } from "../devtools/replay-step.ts";
import { threadTrace } from "../devtools/trace.ts";
import { AppError } from "../errors.ts";
import type { Pricing } from "../providers/pricing.ts";
import type { ModelFactory } from "../runs/model.ts";
import type { createVault } from "../vault/vault.ts";
import { liveStream } from "./devtools-live.ts";
import { requireAdmin } from "./machines.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

export type DevtoolsRouteDeps = {
  version: string;
  live: LiveHub;
  modelFactory: ModelFactory;
  vault: ReturnType<typeof createVault>;
  pricing?: Pricing | undefined;
};

/** A thread's devtools: a nightly's administrator only (D-276). */
export const devtoolsRoutes = (db: Database, deps: DevtoolsRouteDeps) =>
  new Hono<SessionEnv>()
    .use("/devtools/*", async (context, next) => {
      requireAdmin(db, context.var.userId);
      await next();
    })
    .get("/devtools/threads/:threadId", (context) => {
      const threadId = context.req.param("threadId");
      threadMember(db, context.var.userId, threadId);
      return context.json(
        threadTrace(db, threadId, deps.version, deps.pricing),
      );
    })
    /** What a recorded request may leave out when replayed. */
    .get("/devtools/threads/:threadId/steps/:stepId/replay", (context) => {
      const threadId = context.req.param("threadId");
      threadMember(db, context.var.userId, threadId);
      const stepId = context.req.param("stepId");
      const step = loadRecordedStep(db, threadId, stepId);
      return context.json(
        devtoolsReplayOptionsSchema.parse({
          requestId: step.id,
          pieces: replayPieces(step),
        }),
      );
    })
    /** Sends one recorded request again; no tool is executed. */
    .post(
      "/devtools/threads/:threadId/replay",
      jsonBody(devtoolsReplayInputSchema),
      async (context) => {
        const threadId = context.req.param("threadId");
        threadMember(db, context.var.userId, threadId);
        const place = threadPlace(db, threadId);
        if (!place) {
          throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
        }
        const result = await replayStep(
          {
            db,
            vault: deps.vault,
            modelFactory: deps.modelFactory,
            pricing: deps.pricing,
          },
          {
            threadId,
            workspaceId: place.channel.workspaceId,
            userId: context.var.userId,
            body: context.req.valid("json"),
            signal: context.req.raw.signal,
          },
        );
        return context.json(devtoolsReplayResultSchema.parse(result));
      },
    )
    /** What the runs the reader may read are doing now (D-277). */
    .get("/devtools/live", (context) => liveStream(context, db, deps.live));
