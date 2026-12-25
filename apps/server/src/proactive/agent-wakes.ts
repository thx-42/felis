import { readFileSync } from "node:fs";
import type { AgentFile } from "@felis/shared";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Logger } from "pino";
import { z } from "zod";
import { parseAgentFile } from "../agents/agent-file.ts";
import { cardWake } from "../board/card-wake.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { agent, handle, member } from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { bossOf, reachOf } from "../org/org-store.ts";
import { runOutcome } from "../runs/outcome.ts";
import { eventReminds, eventStarts } from "./event-wake.ts";
import { hiddenAsk } from "./hidden-ask.ts";
import { hiddenThread } from "./hidden-thread.ts";
import { nothing } from "./nodes/agent-node.ts";
import { visitsOf } from "./quiet-hours.ts";
import { setHeartbeatSchedule } from "./recurring-schedules.ts";
import type { DueSchedule } from "./scheduler.ts";

export type WakeDeps = {
  db: Database;
  logger: Pick<Logger, "warn" | "error">;
  runs: {
    work(threadId: string, agentMemberId: string): Promise<string>;
    cancel(runId: string): Promise<void>;
  };
  /** Tells the browsers of the workspace something changed. */
  notify: (workspaceId: string) => void;
  /** Tells who wrote an event, before it starts. */
  remindEvent?: (eventId: string, startAt: Date) => Promise<void>;
  /** An agent posted where a human reads it: a notification may follow. */
  onPosted?: ((threadId: string, agentMemberId: string) => void) | undefined;
};

type AgentRow = {
  memberId: string;
  agentId: string;
  filePath: string;
  ownerUserId: string | null;
};

function agentOf(db: Database, memberId: string): AgentRow | undefined {
  return db
    .select({
      memberId: member.id,
      agentId: agent.id,
      filePath: agent.filePath,
      ownerUserId: agent.ownerUserId,
    })
    .from(member)
    .innerJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.id, memberId), isNull(agent.retiredAt)))
    .get();
}

/** The rhythm in the agent's file, read again at each visit (D-087). */
export function heartbeatReader(db: Database, logger: WakeDeps["logger"]) {
  return (workspaceId: string, agentMemberId: string) => {
    const row = agentOf(db, agentMemberId);
    if (!row) return null;
    try {
      const { header } = parseAgentFile(readFileSync(row.filePath, "utf8"));
      const heartbeat = visitsOf(header);
      if (!heartbeat) return null;
      return {
        heartbeat,
        timezone: workspaceTimezone(db, workspaceId),
      };
    } catch (err) {
      logger.error(
        { err, agentMemberId },
        "heartbeat stopped: agent file unreadable",
      );
      return null;
    }
  };
}

/** Puts the heartbeat of every agent whose file asks for one on the schedule. */
export function syncHeartbeats(
  db: Database,
  logger: WakeDeps["logger"],
  now: Date,
) {
  const read = heartbeatReader(db, logger);
  const rows = db
    .select({ memberId: member.id, workspaceId: member.workspaceId })
    .from(member)
    .innerJoin(
      agent,
      and(
        eq(agent.id, member.agentId),
        eq(agent.workspaceId, member.workspaceId),
      ),
    )
    .where(isNull(agent.retiredAt))
    .all();
  for (const row of rows) {
    const found = read(row.workspaceId, row.memberId);
    if (found) {
      setHeartbeatSchedule(db, {
        ...row,
        agentMemberId: row.memberId,
        ...found,
        now,
      });
    }
  }
}

/** The human an agent talks to on its own: its chief, its direct line, or the first human. */
function humanOf(
  db: Database,
  workspaceId: string,
  agentMemberId: string,
  file: AgentFile,
  /** A personal agent speaks to its own human only. */
  owner: string | null,
) {
  const humans = db
    .select({ id: member.id, userId: member.userId, handle: handle.handle })
    .from(member)
    .innerJoin(handle, eq(handle.userId, member.userId))
    .where(and(eq(member.workspaceId, workspaceId), isNotNull(member.userId)))
    .orderBy(asc(member.id))
    .all()
    .filter((row) => owner === null || row.userId === owner);
  const boss = bossOf(db, agentMemberId);
  const line = humans.find((row) => row.handle === file.header.directLine);
  const found = humans.find((row) => row.id === boss) ?? line ?? humans[0];
  if (!found?.userId) return undefined;
  // Placed under another agent, it speaks to a human only by its direct line (D-131).
  const reach = reachOf(db, agentMemberId);
  const mayHear = !reach || reach.includes(found.id) || found === line;
  return { id: found.id, userId: found.userId, mayHear };
}

/** A visit: the agent looks around in its hidden thread and speaks only if it matters. */
async function heartbeat(deps: WakeDeps, due: DueSchedule): Promise<void> {
  const { db } = deps;
  const row = agentOf(db, due.refId);
  if (!row) return;
  const file = parseAgentFile(readFileSync(row.filePath, "utf8"));
  const human = humanOf(
    db,
    due.workspaceId,
    row.memberId,
    file,
    row.ownerUserId,
  );
  if (!human) return;
  const locale = workspaceLocale(db, due.workspaceId);
  const work = hiddenThread(db, {
    userId: human.userId,
    humanMemberId: human.id,
    agentId: row.agentId,
    locale,
  });
  hiddenAsk(
    db,
    work.id,
    human.id,
    translate(locale, "runs:model.heartbeat.ask", { nothing }),
  );
  const runId = await deps.runs.work(work.id, row.memberId);
  const done = runOutcome(db, runId);
  if (done.status === "waiting") await deps.runs.cancel(runId);
  if (done.status !== "done" || !done.reply || done.reply === nothing) return;
  if (!human.mayHear) return;
  postMessage(db, {
    threadId: work.mainId,
    authorMemberId: row.memberId,
    bodyMd: done.reply,
  });
  deps.notify(due.workspaceId);
  deps.onPosted?.(work.mainId, row.memberId);
}

const wakeupPayload = z.object({
  threadId: z.string(),
  note: z.string(),
  by: z.string(),
});

/** A reminder the agent gave itself: it speaks again where it was asked. */
async function wakeup(deps: WakeDeps, due: DueSchedule): Promise<void> {
  const row = agentOf(deps.db, due.refId);
  const payload = wakeupPayload.safeParse(due.payload);
  if (!row || !payload.success) {
    deps.logger.warn(
      { scheduleId: due.id },
      "reminder dropped: agent or thread gone",
    );
    return;
  }
  const { threadId, note, by } = payload.data;
  const locale = workspaceLocale(deps.db, due.workspaceId);
  hiddenAsk(
    deps.db,
    threadId,
    by,
    translate(locale, "runs:model.wakeup.ask", { note }),
  );
  await deps.runs.work(threadId, row.memberId);
  deps.notify(due.workspaceId);
}

const wakers = {
  heartbeat,
  wakeup,
  event: eventStarts,
  event_reminder: eventReminds,
  card: cardWake,
};

/** Heartbeats, reminders and events, run without holding the scheduler back. */
export function createWakes(deps: WakeDeps) {
  return {
    /** Settles once the agent spoke or kept quiet; never rejects. */
    onDue(due: DueSchedule): Promise<void> {
      const run = due.kind === "workflow" ? undefined : wakers[due.kind];
      if (!run) return Promise.resolve();
      return run(deps, due).catch((err: unknown) => {
        deps.logger.error(
          { err, scheduleId: due.id, kind: due.kind },
          "agent wake failed",
        );
      });
    },
  };
}
