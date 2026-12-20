import { isOwnPrivateThread, seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import type { LibraryTarget } from "./note-file.ts";
/**
 * In its private conversation, a personal agent uses its own library (D-290);
 * in any workspace room, it uses only that workspace's library.
 */
export function libraryTargetOf(where: {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
}): LibraryTarget {
  if (!where.threadId || !isOwnPrivateThread(where.db, where.threadId)) {
    return where.workspaceId;
  }
  const seat = seatOf(where.db, where.agentMemberId);
  return seat?.ownerUserId
    ? { kind: "agent", id: seat.agentId }
    : where.workspaceId;
}
