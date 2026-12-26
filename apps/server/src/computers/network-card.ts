import type { ApplyLocalNetworkCard, LocalNetworkCard } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { requireComputers } from "../api/computer.ts";
import { readCard } from "../chat/card.ts";
import { postMessage } from "../chat/post-message.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { computer, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { requireRight } from "../roles/role-guard.ts";
import type { RunService } from "../runs/service.ts";
import type { Computers } from "./service.ts";

export type NetworkCardDeps = {
  db: Database;
  computers: Computers | undefined;
  runs: Pick<RunService, "respond"> & {
    signals: Pick<RunService["signals"], "notify">;
  };
};

function proposalAt(db: Database, userId: string, messageId: string) {
  const row = db.select().from(message).where(eq(message.id, messageId)).get();
  if (!row) throw new AppError("NOT_FOUND", "chat:errors.messageNotFound");
  const human = threadWriter(db, userId, row.threadId);
  const card = readCard(row.card);
  if (card?.kind !== "local_network" || card.applied) {
    throw new AppError("NOT_FOUND", "chat:errors.noProposal");
  }
  return { card, human, threadId: row.threadId, author: row.authorMemberId };
}

/**
 * A human lets a computer reach the local network, as an agent asked: only
 * who may set up the workspace's computers can. The agent hears it, in a
 * message only it reads (D-060), and goes on.
 */
export async function acceptNetworkCard(
  { db, computers, runs }: NetworkCardDeps,
  input: ApplyLocalNetworkCard & { userId: string; messageId: string },
): Promise<LocalNetworkCard> {
  const { userId, messageId, computerId } = input;
  const { card, human, threadId, author } = proposalAt(db, userId, messageId);
  const { workspaceId } = human;
  requireRight(db, userId, workspaceId, "workspace");
  const known = db
    .select({ id: computer.id })
    .from(computer)
    .where(
      and(eq(computer.id, computerId), eq(computer.workspaceId, workspaceId)),
    )
    .get();
  if (!known) throw new AppError("NOT_FOUND", "computers:errors.notFound");
  await requireComputers(computers).setLocalNetwork(computerId, true);
  // Read again: a double click tells the agent only once.
  proposalAt(db, userId, messageId);
  const applied: LocalNetworkCard = { ...card, applied: computerId };
  db.update(message)
    .set({ card: applied })
    .where(eq(message.id, messageId))
    .run();
  const bodyMd = translate(
    workspaceLocale(db, workspaceId),
    "computers:networkOpened",
  );
  const posted = postMessage(db, {
    threadId,
    authorMemberId: human.id,
    bodyMd,
    hidden: true,
  });
  runs.signals.notify(workspaceId);
  runs.respond(threadId, { messageId: posted.id, bodyMd, userId }, [author]);
  return applied;
}
