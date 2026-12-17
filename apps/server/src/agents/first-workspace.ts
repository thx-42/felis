import { and, desc, eq, ne } from "drizzle-orm";
import { readCard } from "../chat/card.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { agent, channel, member, message, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { sharedWorkspaces } from "../spaces.ts";

type Input = {
  userId: string;
  agentId: string;
  messageId?: string | undefined;
};

function placeOfProfile(
  db: Database,
  messageId: string,
): { threadId: string; workspaceId: string } | undefined {
  return db
    .select({
      threadId: message.threadId,
      workspaceId: channel.workspaceId,
    })
    .from(message)
    .innerJoin(thread, eq(thread.id, message.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(eq(message.id, messageId))
    .get();
}

/** Without a proposal (the form filled by hand), the thread the agent last wrote in at home: its birth. */
function placeOfLastWord(
  db: Database,
  agentId: string,
): { threadId: string; workspaceId: string } | undefined {
  return db
    .select({ threadId: message.threadId, workspaceId: channel.workspaceId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .innerJoin(thread, eq(thread.id, message.threadId))
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(
      and(
        eq(member.agentId, agentId),
        eq(channel.workspaceId, agent.workspaceId),
      ),
    )
    .orderBy(desc(message.createdAt))
    .get();
}

function hasOtherPersonalAgent(
  db: Database,
  userId: string,
  agentId: string,
): boolean {
  return (
    db
      .select({ id: agent.id })
      .from(agent)
      .where(and(eq(agent.ownerUserId, userId), ne(agent.id, agentId)))
      .get() !== undefined
  );
}

function hasWorkspaceCard(db: Database, threadId: string): boolean {
  return db
    .select({ card: message.card })
    .from(message)
    .where(eq(message.threadId, threadId))
    .all()
    .some(({ card }) => card !== null && readCard(card)?.kind === "workspace");
}

/**
 * After a person names their first personal agent, the agent offers to open
 * a shared workspace in its own thread (D-278).
 */
export function offerFirstWorkspace(db: Database, input: Input): void {
  const row = db
    .select({ ownerUserId: agent.ownerUserId })
    .from(agent)
    .where(eq(agent.id, input.agentId))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "agents:errors.agentNotFound");
  if (row.ownerUserId !== input.userId) return;
  if (hasOtherPersonalAgent(db, input.userId, input.agentId)) return;
  if (sharedWorkspaces(db, input.userId).length > 0) return;

  const place =
    input.messageId === undefined
      ? placeOfLastWord(db, input.agentId)
      : placeOfProfile(db, input.messageId);
  if (!place) return;
  if (hasWorkspaceCard(db, place.threadId)) return;

  const author = db
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.workspaceId, place.workspaceId),
        eq(member.agentId, input.agentId),
      ),
    )
    .get();
  if (!author) throw new AppError("NOT_FOUND", "chat:errors.memberNotFound");

  const locale = workspaceLocale(db, place.workspaceId);
  postMessage(db, {
    threadId: place.threadId,
    authorMemberId: author.id,
    bodyMd: translate(locale, "agents:onboarding.workspaceOffer"),
    card: {
      kind: "workspace",
      name: translate(locale, "agents:onboarding.workspaceName"),
    },
  });
}
