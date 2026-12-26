import {
  askSpacesSchema,
  type DecideReportItem,
  decideReportItemSchema,
  representativeSchema,
  representHistorySchema,
  representReportSchema,
  setRepresentativeSchema,
  setRepresentLevelSchema,
  spacesAnswerSchema,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Logger } from "pino";
import { threadMember } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { representativeItem } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { askSpaces } from "../representative/ask-spaces.ts";
import {
  mayReply,
  type ReplyDeps,
  sendReply,
} from "../representative/reply.ts";
import {
  type ItemRow,
  readReport,
  representHistory,
  viewItem,
} from "../representative/report.ts";
import {
  followedPlaces,
  readRepresentative,
  setRepresentative,
  setRepresentLevel,
} from "../representative/store.ts";
import type { RunService } from "../runs/service.ts";
import type { ToollessDeps } from "../runs/toolless.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

const base = "/representative";

/** The line, if it is this person's and still waits for them. */
function waitingItem(db: Database, userId: string, id: string) {
  const row = db
    .select()
    .from(representativeItem)
    .where(
      and(eq(representativeItem.id, id), eq(representativeItem.userId, userId)),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  threadMember(db, userId, row.threadId);
  if (viewItem(db, userId, row)?.status !== "asks") {
    throw new AppError("ALREADY_DECIDED", "representative:errors.settled");
  }
  return row;
}

/** Sends the reply as they left it, or leaves the matter to them. */
function settle(
  deps: ReplyDeps,
  userId: string,
  row: ItemRow,
  input: DecideReportItem,
): void {
  const { db } = deps;
  if (input.action === "mine") {
    db.update(representativeItem)
      .set({ status: "mine" })
      .where(eq(representativeItem.id, row.id))
      .run();
    return;
  }
  const place = followedPlaces(db).find(
    (one) => one.userId === userId && one.workspaceId === row.workspaceId,
  );
  if (!place || !mayReply(db, place, row)) {
    throw new AppError("FORBIDDEN", "representative:errors.cannotWrite");
  }
  sendReply(deps, place, row, { text: input.text, status: "sent" });
}

/**
 * The agent that stands for the reader in their workspaces (D-427): whom they
 * chose, what it may do, and what it tells them. Theirs alone, never an agent's.
 */
export function representativeRoutes(
  deps: ToollessDeps & {
    runs: Pick<RunService, "signals" | "respond">;
    logger?: Logger | undefined;
  },
) {
  const { db, logger } = deps;
  const notify = (workspaceId: string) => deps.runs.signals.notify(workspaceId);
  return new Hono<SessionEnv>()
    .get(base, (context) =>
      context.json(
        representativeSchema.parse(readRepresentative(db, context.var.userId)),
      ),
    )
    .put(base, jsonBody(setRepresentativeSchema), (context) => {
      const { userId } = context.var;
      setRepresentative(db, userId, context.req.valid("json"));
      return context.json(
        representativeSchema.parse(readRepresentative(db, userId)),
      );
    })
    .put(
      `${base}/places/:workspaceId`,
      jsonBody(setRepresentLevelSchema),
      (context) => {
        const { userId } = context.var;
        const workspaceId = context.req.param("workspaceId");
        requireMember(db, userId, workspaceId);
        const { level } = context.req.valid("json");
        setRepresentLevel(db, userId, workspaceId, level);
        return context.json(
          representativeSchema.parse(readRepresentative(db, userId)),
        );
      },
    )
    .get(`${base}/report`, (context) =>
      context.json(
        representReportSchema.parse(readReport(db, context.var.userId)),
      ),
    )
    .get(`${base}/history`, (context) =>
      context.json(
        representHistorySchema.parse({
          items: representHistory(db, context.var.userId),
        }),
      ),
    )
    .post(`${base}/items/:id`, jsonBody(decideReportItemSchema), (context) => {
      const { userId } = context.var;
      const row = waitingItem(db, userId, context.req.param("id"));
      settle(
        { db, notify, onAnswered: deps.runs.respond },
        userId,
        row,
        context.req.valid("json"),
      );
      return context.body(null, 204);
    })
    .post(`${base}/ask`, jsonBody(askSpacesSchema), async (context) => {
      const { question } = context.req.valid("json");
      try {
        const answer = await askSpaces(deps, context.var.userId, question);
        return context.json(spacesAnswerSchema.parse(answer));
      } catch (error) {
        if (error instanceof AppError) throw error;
        logger?.warn({ err: error }, "asking the workspaces failed");
        throw new AppError("INTERNAL", "representative:errors.askFailed", {
          cause: error,
        });
      }
    });
}
