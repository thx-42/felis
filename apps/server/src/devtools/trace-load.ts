import { asc, eq, inArray } from "drizzle-orm";
import { threadPlace } from "../chat/access.ts";
import { contextMessages } from "../chat/lineage.ts";
import type { Database } from "../db/database.ts";
import {
  devtoolsBlob,
  devtoolsStep,
  provider,
  run,
  toolCall,
  user,
} from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { memberHandles } from "../runs/member-handles.ts";

export type StepRow = typeof devtoolsStep.$inferSelect;
export type ToolCallRow = typeof toolCall.$inferSelect;
export type RunRow = typeof run.$inferSelect;

/** Stored blobs, read once and parsed: the steps share most of them. */
function readBlobs(db: Database, steps: StepRow[]): Map<string, unknown> {
  const hashes = new Set<string>();
  for (const step of steps) {
    hashes.add(step.instructionsHash);
    hashes.add(step.piecesHash);
    hashes.add(step.toolsHash);
    for (const hash of step.messageHashes) hashes.add(hash);
    for (const hash of step.responseHashes) hashes.add(hash);
  }
  const all = [...hashes];
  const blobs = new Map<string, unknown>();
  for (let start = 0; start < all.length; start += 500) {
    const rows = db
      .select()
      .from(devtoolsBlob)
      .where(inArray(devtoolsBlob.hash, all.slice(start, start + 500)))
      .all();
    for (const row of rows) blobs.set(row.hash, JSON.parse(row.body));
  }
  return blobs;
}

function userHandles(db: Database, calls: ToolCallRow[]): Map<string, string> {
  const ids = [
    ...new Set(
      calls.flatMap((call) => (call.decidedBy ? [call.decidedBy] : [])),
    ),
  ];
  if (ids.length === 0) return new Map();
  const rows = db
    .select({ id: user.id, handle: user.handle })
    .from(user)
    .where(inArray(user.id, ids))
    .all();
  return new Map(rows.map((row) => [row.id, row.handle]));
}

/** Everything the devtools read about a thread. */
export function loadThread(db: Database, threadId: string) {
  const place = threadPlace(db, threadId);
  if (!place) throw new AppError("NOT_FOUND", "chat:errors.threadNotFound");
  const runs = db
    .select({ run, providerName: provider.name })
    .from(run)
    .leftJoin(provider, eq(provider.id, run.providerId))
    .where(eq(run.threadId, threadId))
    .orderBy(asc(run.startedAt))
    .all();
  const steps = db
    .select()
    .from(devtoolsStep)
    .where(eq(devtoolsStep.threadId, threadId))
    .orderBy(asc(devtoolsStep.startedAt))
    .all();
  const calls = db
    .select()
    .from(toolCall)
    .where(eq(toolCall.threadId, threadId))
    .orderBy(asc(toolCall.startedAt))
    .all();
  return {
    place,
    runs,
    steps,
    calls,
    messages: contextMessages(db, threadId),
    handles: memberHandles(db, place.channel.workspaceId),
    deciders: userHandles(db, calls),
    blobs: readBlobs(db, steps),
  };
}

export type Loaded = ReturnType<typeof loadThread>;
