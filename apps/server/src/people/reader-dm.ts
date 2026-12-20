import { and, eq } from "drizzle-orm";
import { openDm } from "../chat/dms.ts";
import type { Database } from "../db/database.ts";
import { member } from "../db/schema.ts";
import { authorize } from "../permissions/authorize.ts";

type Reader = { db: Database; workspaceId: string; agentMemberId: string };

/** May the reading agent read cards and the library, and post its message. */
export function readerMayTell(agentMemberId: string): boolean {
  return (["card.read", "library.read", "message.post"] as const).every(
    (action) =>
      authorize({
        action,
        actorMemberId: agentMemberId,
        targetMemberId: agentMemberId,
      }) === "allow",
  );
}

/** The DM between a human member and the agent that read their files. */
export function readerThread(
  { db, workspaceId, agentMemberId }: Reader,
  memberId: string,
): string | null {
  const of = (id: string) =>
    db
      .select()
      .from(member)
      .where(and(eq(member.workspaceId, workspaceId), eq(member.id, id)))
      .get();
  const human = of(memberId);
  const reader = of(agentMemberId);
  if (!human?.userId || !reader?.agentId) return null;
  return openDm(db, human.userId, reader.agentId, workspaceId).threadId;
}
