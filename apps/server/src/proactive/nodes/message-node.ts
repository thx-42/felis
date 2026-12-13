import type { WorkflowNode } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { homeMemberOf, seatOf } from "../../agents/seat.ts";
import { writersIn } from "../../chat/access.ts";
import { openDm } from "../../chat/dms.ts";
import { postMessage } from "../../chat/post-message.ts";
import { isRoom } from "../../chat/room-kind.ts";
import type { Database } from "../../db/database.ts";
import { channel, thread } from "../../db/schema.ts";
import { AppError } from "../../errors.ts";
import { authorize } from "../../permissions/authorize.ts";
import { isSpaceOf } from "../../spaces.ts";
import type { NodeOutcome, NodeRun } from "../workflow-run.ts";
import { memberByHandle } from "./member-lookup.ts";

type MessageNode = Extract<WorkflowNode, { type: "message" }>;

export type MessageNodeDeps = {
  db: Database;
  /** Tells the browsers of the workspace something changed. */
  notify: (workspaceId: string) => void;
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
};

type Sender = { memberId: string; agentId: string };

/**
 * The private conversation of a message node. A visitor's is at home, and only
 * its human's own space may carry something there.
 */
function privateThread(
  db: Database,
  workspaceId: string,
  humanHandle: string,
  sender: Sender,
): { threadId: string; authorId: string } {
  const human = memberByHandle(db, workspaceId, humanHandle, "human");
  if (!human.userId)
    throw new AppError("NOT_FOUND", "runs:errors.nodeNoConversation");
  const visiting = seatOf(db, sender.memberId)?.away ?? false;
  if (visiting && !isSpaceOf(db, workspaceId, human.userId)) {
    throw new AppError("FORBIDDEN", "runs:errors.nodeVisitorDm");
  }
  const authorId = visiting
    ? (homeMemberOf(db, sender.memberId) ?? sender.memberId)
    : sender.memberId;
  return {
    threadId: openDm(db, human.userId, sender.agentId).threadId,
    authorId,
  };
}

/** The main thread of the destination, and who the agent is there. */
function destinationOf(
  db: Database,
  workspaceId: string,
  node: MessageNode,
  sender: Sender,
): { threadId: string; authorId: string } {
  const { destination } = node.config;
  if (destination.kind === "dm") {
    return privateThread(db, workspaceId, destination.human, sender);
  }
  const row = db
    .select({ id: thread.id })
    .from(thread)
    .innerJoin(channel, eq(channel.id, thread.channelId))
    .where(
      and(
        eq(channel.id, destination.roomId),
        eq(channel.workspaceId, workspaceId),
        isRoom(),
        eq(thread.isMain, true),
      ),
    )
    .get();
  if (!row) {
    throw new AppError("NOT_FOUND", "runs:errors.nodeNoRoom", {
      params: { room: destination.roomId },
    });
  }
  return { threadId: row.id, authorId: sender.memberId };
}

/** Posts the text as the agent, in a private conversation or a room. */
export async function runMessageNode(
  deps: MessageNodeDeps,
  run: NodeRun<MessageNode>,
): Promise<NodeOutcome> {
  const { db } = deps;
  const { config } = run.node;
  const agent = memberByHandle(db, run.workspaceId, config.agent, "agent");
  if (!agent.agentId) {
    throw new AppError("NOT_FOUND", "runs:errors.nodeNoMember", {
      params: { handle: config.agent },
    });
  }
  const verdict = authorize({
    actorMemberId: agent.id,
    targetMemberId: agent.id,
    action: "message.post",
  });
  const { threadId, authorId } = destinationOf(db, run.workspaceId, run.node, {
    memberId: agent.id,
    agentId: agent.agentId,
  });
  if (verdict !== "allow" || writersIn(db, threadId, [authorId]).length === 0) {
    throw new AppError("FORBIDDEN", "runs:errors.nodeNotInRoom", {
      params: { agent: config.agent },
    });
  }
  const text = run.fill(config.text).trim();
  if (!text) return { status: "stop", output: {} };
  const posted = postMessage(db, {
    threadId,
    authorMemberId: authorId,
    bodyMd: text,
  });
  deps.notify(run.workspaceId);
  deps.onPosted?.(threadId, authorId);
  return {
    status: "done",
    output: { message_id: posted.id, thread_id: threadId },
  };
}
