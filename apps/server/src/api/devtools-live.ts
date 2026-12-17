import type { DevtoolsLive, LiveRun } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { readsThread, threadPlace, writesIn } from "../chat/access.ts";
import type { Database } from "../db/database.ts";
import { member } from "../db/schema.ts";
import { type LiveHub, outputTokens } from "../devtools/live.ts";
import type { SessionEnv } from "./session.ts";

/** At most a few snapshots a second, however fast the model writes. */
const throttleMs = 250;
const heartbeatMs = 15_000;
// The browser reconnects by itself, which checks the session again.
const streamLifetimeMs = 5 * 60_000;

type Rights = { reads: boolean; writes: boolean };

/** What the reader may see of a thread: the chat's own rules. */
function rightsIn(db: Database, userId: string, threadId: string): Rights {
  const place = threadPlace(db, threadId);
  if (!place) return { reads: false, writes: false };
  const reader = db
    .select()
    .from(member)
    .where(
      and(
        eq(member.userId, userId),
        eq(member.workspaceId, place.channel.workspaceId),
      ),
    )
    .get();
  if (!reader || !readsThread(db, place, reader.id)) {
    return { reads: false, writes: false };
  }
  return { reads: true, writes: writesIn(db, place.channel, reader.id) };
}

/** Every live run of the instance that the reader may read (D-277). */
export function liveSnapshot(
  db: Database,
  live: LiveHub,
  userId: string,
): DevtoolsLive {
  const rights = new Map<string, Rights>();
  const of = (threadId: string) => {
    const known = rights.get(threadId);
    if (known) return known;
    const found = rightsIn(db, userId, threadId);
    rights.set(threadId, found);
    return found;
  };
  const runs: LiveRun[] = [];
  for (const entry of live.entries()) {
    const right = of(entry.threadId);
    if (!right.reads) continue;
    const { calls: _calls, received: _received, ...shown } = entry;
    runs.push({
      ...shown,
      outputTokens: outputTokens(entry),
      canStop: right.writes,
    });
  }
  const last = live.last();
  return {
    at: Date.now(),
    runs,
    last: last && of(last.threadId).reads ? last : null,
  };
}

export function liveStream(
  context: Context<SessionEnv>,
  db: Database,
  live: LiveHub,
) {
  const userId = context.var.userId;
  return streamSSE(context, async (stream) => {
    const closed = new AbortController();
    stream.onAbort(() => closed.abort());
    let dirty = true;
    let wake: (() => void) | undefined;
    const stop = live.subscribe(() => {
      dirty = true;
      wake?.();
    });
    closed.signal.addEventListener("abort", () => wake?.());
    const until = Date.now() + streamLifetimeMs;
    try {
      while (!closed.signal.aborted && Date.now() < until) {
        if (dirty) {
          dirty = false;
          const data = JSON.stringify(liveSnapshot(db, live, userId));
          await stream.writeSSE({ data });
          await stream.sleep(throttleMs);
          continue;
        }
        const woken = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => resolve(false), heartbeatMs);
          wake = () => {
            clearTimeout(timer);
            resolve(true);
          };
        });
        wake = undefined;
        if (!woken && !closed.signal.aborted) await stream.write(": ping\n\n");
      }
    } finally {
      stop();
    }
  });
}
