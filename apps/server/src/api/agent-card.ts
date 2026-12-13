import {
  type ApplyAgentCard,
  applyAgentCardSchema,
  createAgentResponseSchema,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { readAgentFile, writeAgentFile } from "../agents/agent-store.ts";
import { createAgent } from "../agents/create-agent.ts";
import { readCard } from "../chat/card.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { agent, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** The agent card of a message the human can read, still waiting for them. */
function waitingCard(
  db: Database,
  input: { userId: string; workspaceId: string; messageId: string },
) {
  const row = db
    .select()
    .from(message)
    .where(eq(message.id, input.messageId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const human = threadWriter(db, input.userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "agent" || human.workspaceId !== input.workspaceId) {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  if (card.createdHandle) {
    throw new AppError("AGENT_CARD_APPLIED", "agents:errors.cardApplied");
  }
  return { row, card };
}

/** The power zone a human chose on the card, written into the new agent. */
async function givePowers(db: Database, body: ApplyAgentCard) {
  const row = db
    .select({ filePath: agent.filePath })
    .from(agent)
    .where(eq(agent.handle, body.handle))
    .get();
  if (!row) return;
  const file = await readAgentFile(row.filePath);
  await writeAgentFile(row.filePath, {
    ...file,
    header: {
      ...file.header,
      ...(body.computer && { computer: true as const }),
      ...(body.computer && body.access === "ask" && { access: "ask" as const }),
    },
  });
}

/** The agents proposed in a chat, created as a human accepts them. */
export function agentCardRoutes(db: Database, dataDir: string) {
  return new Hono<SessionEnv>().post(
    "/workspaces/:workspaceId/agent-cards/:messageId",
    jsonBody(applyAgentCardSchema),
    async (context) => {
      const userId = context.var.userId;
      const { workspaceId } = requireMember(
        db,
        userId,
        context.req.param("workspaceId"),
      );
      const found = waitingCard(db, {
        userId,
        workspaceId,
        messageId: context.req.param("messageId"),
      });
      const body = context.req.valid("json");
      const {
        instructions,
        access: _access,
        computer: _c,
        ...agentInput
      } = body;
      const created = await createAgent(db, dataDir, workspaceId, {
        ...agentInput,
        body: instructions,
      });
      await givePowers(db, body);
      db.update(message)
        .set({ card: { ...found.card, createdHandle: body.handle } })
        .where(eq(message.id, found.row.id))
        .run();
      return context.json(createAgentResponseSchema.parse(created), 201);
    },
  );
}
