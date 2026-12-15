import type { WorkspaceEvent } from "@felis/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { readsThread, threadPlace } from "../chat/access.ts";
import { threadWriter } from "../chat/threads.ts";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { lastSeq, readEvents } from "../runs/journal.ts";
import type { RunService } from "../runs/service.ts";
import { requireMember, type SessionEnv } from "./session.ts";

const heartbeatMs = 15_000;
// The browser reconnects by itself, which checks the session again.
const streamLifetimeMs = 5 * 60_000;

/** Stopping or replaying an agent's turn is for those who write there. */
function assertRunAccess(db: Database, userId: string, runId: string): void {
  const row = db.select().from(run).where(eq(run.id, runId)).get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.runNotFound");
  threadWriter(db, userId, row.threadId);
}

function startingPoint(context: Context, fallback: number): number {
  const value =
    context.req.header("last-event-id") ?? context.req.query("after");
  const seq = Number(value);
  return value !== undefined && Number.isSafeInteger(seq) && seq >= 0
    ? seq
    : fallback;
}

/** One thread's visibility is asked once per fetched batch of events. */
function memoizedReadable(db: Database, reader: string) {
  const allowed = new Map<string, boolean>();
  return (entry: WorkspaceEvent): boolean => {
    if (!("threadId" in entry.payload)) return true;
    const threadId = entry.payload.threadId;
    const known = allowed.get(threadId);
    if (known !== undefined) return known;
    const place = threadPlace(db, threadId);
    const visible = place !== undefined && readsThread(db, place, reader);
    allowed.set(threadId, visible);
    return visible;
  };
}

function eventStream(
  context: Context<SessionEnv>,
  db: Database,
  runs: RunService,
  workspaceId: string,
) {
  const reader = requireMember(db, context.var.userId, workspaceId).id;
  let cursor = startingPoint(context, lastSeq(db, workspaceId));
  return streamSSE(context, async (stream) => {
    const closed = new AbortController();
    stream.onAbort(() => closed.abort());
    const until = Date.now() + streamLifetimeMs;
    await stream.write(": ok\n\n");
    while (!closed.signal.aborted && Date.now() < until) {
      const events = readEvents(db, workspaceId, cursor);
      let sent = cursor;
      const readable = memoizedReadable(db, reader);
      for (const entry of events) {
        cursor = entry.seq;
        if (!readable(entry)) continue;
        sent = entry.seq;
        await stream.writeSSE({
          id: String(entry.seq),
          data: JSON.stringify(entry),
        });
      }
      // Events this reader may not see still move its reconnection point: an
      // id alone, which the browser keeps without dispatching anything.
      if (cursor > sent) await stream.write(`id: ${cursor}\n\n`);
      if (events.length > 0) continue;
      const woken = await runs.signals.wait(
        workspaceId,
        heartbeatMs,
        closed.signal,
      );
      if (!woken && !closed.signal.aborted) await stream.write(": ping\n\n");
    }
  });
}

export function runRoutes(db: Database, runs: RunService) {
  return new Hono<SessionEnv>()
    .post("/runs/:id/cancel", async (context) => {
      assertRunAccess(db, context.var.userId, context.req.param("id"));
      await runs.cancel(context.req.param("id"));
      return context.json({ ok: true });
    })
    .post("/runs/:id/retry", (context) => {
      assertRunAccess(db, context.var.userId, context.req.param("id"));
      return context.json({ runId: runs.retry(context.req.param("id")) }, 201);
    })
    .get("/workspaces/:ws/events", (context) => {
      const workspaceId = context.req.param("ws");
      requireMember(db, context.var.userId, workspaceId);
      return eventStream(context, db, runs, workspaceId);
    });
}
