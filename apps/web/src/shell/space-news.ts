import { useRoomUnread } from "../app-views/queries.ts";
import { useDms } from "../dms/queries.ts";
import { unreadByWorkspace } from "../dms/unread.ts";
import { useNeedsBySpace } from "../panel/needs-badge.tsx";

/** What is new in each space: unread messages, and requests that wait for one. */
export function useSpaceNews(): Readonly<Record<string, number>> {
  const rooms = useRoomUnread();
  const needs = useNeedsBySpace();
  const total: Record<string, number> = {
    ...unreadByWorkspace(useDms().data?.dms ?? []),
  };
  for (const part of [rooms, needs]) {
    for (const [id, count] of Object.entries(part)) {
      total[id] = (total[id] ?? 0) + count;
    }
  }
  return total;
}
