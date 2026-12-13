import type { Sidebar } from "@felis/shared";
import { lastSeen } from "../sessions/last-seen.ts";

export type FirstThread = { roomId: string; threadId: string };

/** The first room, at the session one was in when leaving it. */
export function firstThread(
  sidebar: Sidebar | undefined,
  storage?: Storage,
): FirstThread | undefined {
  const room = sidebar?.rooms[0];
  if (room === undefined) return undefined;
  const seen = lastSeen(room.id, storage);
  const known =
    seen !== undefined && room.threads.some((thread) => thread.id === seen);
  return { roomId: room.id, threadId: known ? seen : room.mainThreadId };
}
