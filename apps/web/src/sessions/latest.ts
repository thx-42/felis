type Listed = { id: string; unread: number; temporary?: boolean | undefined };

/**
 * Where a room or an agent opens: the session one was in when leaving, else
 * the one waiting to be read, else the newest, else its own first conversation.
 */
export function latestSession(
  threads: readonly Listed[],
  fallback: string,
  lastSeen?: string,
): string {
  const kept = threads.filter((thread) => !thread.temporary);
  if (lastSeen !== undefined && kept.some((thread) => thread.id === lastSeen)) {
    return lastSeen;
  }
  const unread = kept.findLast((thread) => thread.unread > 0);
  return (unread ?? kept.at(-1))?.id ?? fallback;
}
