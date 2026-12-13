import type { Sidebar } from "@felis/shared";
import { useEffect } from "react";

const key = (roomId: string) => `felis.lastSession.${roomId}`;

/** The session one was reading in a room when leaving it, if any. */
export function lastSeen(
  roomId: string,
  storage: Storage | undefined = globalThis.localStorage,
): string | undefined {
  return storage?.getItem(key(roomId)) ?? undefined;
}

export function rememberSession(
  roomId: string,
  threadId: string,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  storage?.setItem(key(roomId), threadId);
}

/** Keeps, for each room, the session last opened in it. */
export function useRememberSession(
  sidebar: Sidebar | undefined,
  threadId: string | undefined,
): void {
  useEffect(() => {
    if (sidebar === undefined || threadId === undefined) return;
    const room = sidebar.rooms.find(
      (entry) =>
        entry.mainThreadId === threadId ||
        entry.threads.some((thread) => thread.id === threadId),
    );
    if (room !== undefined) rememberSession(room.id, threadId);
  }, [sidebar, threadId]);
}
