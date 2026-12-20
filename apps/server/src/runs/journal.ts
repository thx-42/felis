import { type WorkspaceEvent, workspaceEventSchema } from "@felis/shared";
import { and, asc, desc, eq, gt, inArray, max } from "drizzle-orm";
import type { Logger } from "pino";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { event } from "../db/schema.ts";
import {
  emitProgress,
  type OnRunProgress,
  type RunProgressJob,
} from "./progress.ts";

type Payload<T> = Extract<WorkspaceEvent, { type: T }>["payload"];

export function appendEvent<T extends WorkspaceEvent["type"]>(
  db: Database,
  workspaceId: string,
  type: T,
  payload: Payload<T>,
): void {
  const runId = "runId" in payload ? payload.runId : null;
  db.insert(event)
    .values({
      workspaceId,
      runId,
      type,
      payloadJson: payload,
      createdAt: new Date(),
    })
    .run();
}

export function readEvents(
  db: Database,
  workspaceId: string,
  after: number,
): WorkspaceEvent[] {
  return db
    .select()
    .from(event)
    .where(and(eq(event.workspaceId, workspaceId), gt(event.seq, after)))
    .orderBy(asc(event.seq))
    .limit(500)
    .all()
    .map((row) =>
      workspaceEventSchema.parse({
        seq: row.seq,
        type: row.type,
        payload: row.payloadJson,
      }),
    );
}

export function lastSeq(db: Database, workspaceId: string): number {
  const row = db
    .select({ seq: max(event.seq) })
    .from(event)
    .where(eq(event.workspaceId, workspaceId))
    .get();
  return row?.seq ?? 0;
}

const textPayload = z.object({ delta: z.string() });

/** The text a run has produced so far. */
export function runText(db: Database, runId: string): string {
  return db
    .select({ payload: event.payloadJson })
    .from(event)
    .where(and(eq(event.runId, runId), eq(event.type, "run.text")))
    .orderBy(asc(event.seq))
    .all()
    .map((row) => textPayload.parse(row.payload).delta)
    .join("");
}

/** What a running agent is doing: the tool it uses, or null when thinking. */
export function reportActivity(
  deps: {
    db: Database;
    notify: (workspaceId: string) => void;
    onProgress?: OnRunProgress | undefined;
    logger?: Logger | undefined;
  },
  job: RunProgressJob,
  tool: string | null,
): void {
  const { runId, threadId, workspaceId } = job;
  appendEvent(deps.db, workspaceId, "run.activity", { runId, threadId, tool });
  deps.notify(workspaceId);
  emitProgress(deps, job, { type: "run.activity", tool });
}

const activityPayload = z.object({ tool: z.string().nullable() });

/** The run's latest activity, to show it again after a reload. */
export function runDoing(db: Database, runId: string): string | null {
  const row = db
    .select({ type: event.type, payload: event.payloadJson })
    .from(event)
    .where(
      and(
        eq(event.runId, runId),
        inArray(event.type, ["run.text", "run.activity"]),
      ),
    )
    .orderBy(desc(event.seq))
    .limit(1)
    .get();
  if (!row) return null;
  return row.type === "run.text"
    ? "writing"
    : activityPayload.parse(row.payload).tool;
}
