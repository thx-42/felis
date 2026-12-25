import { and, eq } from "drizzle-orm";
import { readsThread, threadPlace } from "../chat/access.ts";
import { insertThread } from "../chat/branch.ts";
import { openDm } from "../chat/dms.ts";
import { eraseMaking } from "../chat/erase-making.ts";
import type { Database } from "../db/database.ts";
import { channel, workflow, workflowChat } from "../db/schema.ts";
import type { RunService } from "../runs/service.ts";
import { workflowIn } from "./workflow-store.ts";

/** The automation a conversation is about, if it is one's own (D-415). */
export function workflowOfThread(
  db: Pick<Database, "select">,
  threadId: string,
) {
  return db
    .select({ id: workflow.id, name: workflow.name })
    .from(workflowChat)
    .innerJoin(workflow, eq(workflow.id, workflowChat.workflowId))
    .where(eq(workflowChat.threadId, threadId))
    .get();
}

const mine = (workflowId: string, memberId: string) =>
  and(
    eq(workflowChat.workflowId, workflowId),
    eq(workflowChat.memberId, memberId),
  );

type Reader = {
  workspaceId: string;
  workflowId: string;
  memberId: string;
};

/** The reader's conversation about an automation, with whom, if any yet. */
export function workflowConversation(db: Database, reader: Reader) {
  const { workspaceId, workflowId, memberId } = reader;
  workflowIn(db, workspaceId, workflowId);
  const own = db
    .select({
      threadId: workflowChat.threadId,
    })
    .from(workflowChat)
    .where(mine(workflowId, memberId))
    .get();
  if (!own) return null;
  const place = threadPlace(db, own.threadId);
  if (!place || !readsThread(db, place, memberId)) return null;
  const agentMemberId = db
    .select({ id: channel.principalAgentMemberId })
    .from(channel)
    .where(eq(channel.id, place.channel.id))
    .get()?.id;
  return agentMemberId ? { threadId: own.threadId, agentMemberId } : null;
}

/** Opens it the first time, in the reader's private chat with that agent. */
export function openWorkflowConversation(
  db: Database,
  reader: Reader & { userId: string; agentId: string },
) {
  const found = workflowConversation(db, reader);
  if (found) return found;
  const { workspaceId, workflowId, memberId, userId, agentId } = reader;
  const { threadId } = openDm(db, userId, agentId, workspaceId);
  const { id } = insertThread(db, threadId, {
    memberId,
    title: workflowIn(db, workspaceId, workflowId).name,
    titled: true,
    // Shown on the automation's page, and not among the messages.
    forArtifact: true,
  });
  db.insert(workflowChat)
    .values({ workflowId, memberId, threadId: id })
    .onConflictDoUpdate({
      target: [workflowChat.workflowId, workflowChat.memberId],
      set: { threadId: id },
    })
    .run();
  return workflowConversation(db, reader);
}

/** Every conversation about an automation, before it is deleted. */
export function workflowThreads(db: Database, workflowId: string): string[] {
  return db
    .select({ threadId: workflowChat.threadId })
    .from(workflowChat)
    .where(eq(workflowChat.workflowId, workflowId))
    .all()
    .map(({ threadId }) => threadId);
}

/** No page shows them once their automation is gone. */
export async function eraseWorkflowThreads(
  db: Database,
  runs: RunService,
  threadIds: readonly string[],
): Promise<void> {
  for (const threadId of threadIds) await eraseMaking(db, runs, threadId);
}
