import type { ApplyGatewayCard, GatewayCard } from "@felis/shared";
import { eq } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import { postMessage } from "../chat/post-message.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { GatewayRuns, GatewayService } from "./types.ts";

export type GatewayCardDeps = {
  db: Database;
  gateway: GatewayService;
  runs: Pick<GatewayRuns, "respond" | "signals">;
};

/** A messaging app card, read by a human who may write in its thread. */
function gatewayCardAt(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const human = threadWriter(db, userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "gateway" || !row.authorMemberId) {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  return {
    card,
    threadId: row.threadId,
    agentMemberId: row.authorMemberId,
    workspaceId: human.workspaceId,
    humanMemberId: human.id,
  };
}

/**
 * A human accepts an agent's offer to answer from a messaging app: the
 * connection is created in their name (their rights decide), its tokens go
 * to the vault, and the agent hears, in a message only it reads (D-060),
 * how the connection stands so that it guides the pairing.
 */
export async function acceptGatewayCard(
  deps: GatewayCardDeps,
  input: ApplyGatewayCard & { userId: string; messageId: string },
): Promise<GatewayCard> {
  const found = gatewayCardAt(deps.db, input.userId, input.messageId);
  const { card, workspaceId } = found;
  if (card.applied) {
    throw new AppError("GATEWAY_CARD_APPLIED", "gateway:errors.cardApplied");
  }
  const created = deps.gateway.createConnection(workspaceId, input.userId, {
    network: card.network,
    name: card.name,
    agentMemberId: found.agentMemberId,
    ...(card.network === "slack" && { config: { slackAppName: card.name } }),
    secrets: input.secrets,
  });
  const applied: GatewayCard = { ...card, applied: created.id };
  // Marked before the first wait, so that a double click adds nothing twice.
  deps.db
    .update(message)
    .set({ card: applied })
    .where(eq(message.id, input.messageId))
    .run();
  // A failed start is kept on the connection (status, lastError): told below.
  await deps.gateway.startConnection(created.id).catch(() => undefined);
  const started = deps.gateway
    .getOverview(workspaceId, input.userId)
    .connections.find((one) => one.id === created.id);
  const locale = workspaceLocale(deps.db, workspaceId);
  const body = translate(
    locale,
    started?.status === "error"
      ? "gateway:card.failed"
      : "gateway:card.created",
    { name: card.name, network: card.network },
  );
  const posted = postMessage(deps.db, {
    threadId: found.threadId,
    authorMemberId: found.humanMemberId,
    bodyMd: body,
    hidden: true,
  });
  deps.runs.signals.notify(workspaceId);
  deps.runs.respond(
    found.threadId,
    { messageId: posted.id, bodyMd: body, userId: input.userId },
    [found.agentMemberId],
  );
  return applied;
}
