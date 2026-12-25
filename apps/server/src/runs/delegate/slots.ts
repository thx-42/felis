import { homeOf } from "../../agents/seat.ts";
import type { Database } from "../../db/database.ts";
import { aiSettingsOf } from "../../providers/ai-settings.ts";

type Line = { active: number; waiting: (() => void)[] };

/** The sub-agents at work, by the run that asked for them. */
const lines = new Map<string, Line>();

function leave(runId: string, line: Line): void {
  const next = line.waiting.shift();
  // The place goes straight to the next one: it was never free.
  if (next) next();
  else if (--line.active === 0) lines.delete(runId);
}

function turnIn(line: Line, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const enter = () => {
      signal.removeEventListener("abort", stop);
      resolve();
    };
    const stop = () => {
      line.waiting = line.waiting.filter((one) => one !== enter);
      reject(signal.reason);
    };
    line.waiting.push(enter);
    signal.addEventListener("abort", stop, { once: true });
  });
}

/** Waits for a place among the sub-agents the space lets one agent run at once. */
export async function withSlot<T>(
  db: Database,
  job: { runId: string; agentMemberId: string },
  signal: AbortSignal,
  work: () => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  const { subAgents } = aiSettingsOf(db, homeOf(db, job.agentMemberId));
  const line = lines.get(job.runId) ?? { active: 0, waiting: [] };
  lines.set(job.runId, line);
  if (line.active < subAgents) line.active += 1;
  else await turnIn(line, signal);
  try {
    return await work();
  } finally {
    leave(job.runId, line);
  }
}
