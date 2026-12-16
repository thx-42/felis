import { answerWorkspaceCardSchema, type WorkspaceCard } from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { readCard } from "../chat/card.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { createSharedWorkspace } from "../spaces.ts";
import type { SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

type Deps = { db: Database };
type Outcome = NonNullable<WorkspaceCard["outcome"]>;

/** The workspace card of a message the human can write in, still open. */
function waitingCard(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  threadWriter(db, userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "workspace") {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  if (card.outcome) {
    throw new AppError(
      "WORKSPACE_CARD_ANSWERED",
      "chat:errors.workspaceCardAnswered",
    );
  }
  return { row, card };
}

function recordOutcome(
  db: Database,
  messageId: string,
  card: WorkspaceCard,
  outcome: Outcome,
): void {
  db.update(message)
    .set({ card: { ...card, outcome } })
    .where(eq(message.id, messageId))
    .run();
}

/** The workspaces agents propose in a chat, as a human creates or declines them. */
export function workspaceCardRoutes({ db }: Deps) {
  return new Hono<SessionEnv>().post(
    "/workspace-cards/:messageId",
    jsonBody(answerWorkspaceCardSchema),
    (context) => {
      const userId = context.var.userId;
      const { row, card } = waitingCard(
        db,
        userId,
        context.req.param("messageId"),
      );
      const body = context.req.valid("json");
      if (body.choice === "decline") {
        recordOutcome(db, row.id, card, { kind: "declined" });
        return context.json({});
      }
      const workspace = createSharedWorkspace(db, userId, body.workspace, true);
      recordOutcome(db, row.id, card, {
        kind: "created",
        workspaceId: workspace.id,
        name: workspace.name,
      });
      return context.json({ workspace }, 201);
    },
  );
}
