import type { ProjectActivity, ProjectDay } from "@felis/shared";
import { and, gte, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { message, run } from "../db/schema.ts";
import { totals } from "../runs/stats.ts";
import { GIT, type Link, runGit } from "./project-git-exec.ts";
import { threadsOf } from "./project-threads.ts";

const dayMs = 24 * 60 * 60 * 1000;
export const ACTIVITY_DAYS = 183;

const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

type Lines = Map<string, { added: number; removed: number }>;

/** `git log --numstat` of every branch, summed per day; binary files count for nothing. */
export function parseNumstat(stdout: string): Lines {
  const lines: Lines = new Map();
  let day = "";
  for (const line of stdout.split("\n")) {
    if (line.startsWith("@")) {
      day = line.slice(1).trim();
      continue;
    }
    const counted = /^(\d+)\t(\d+)\t/.exec(line);
    if (!counted || day === "") continue;
    const total = lines.get(day) ?? { added: 0, removed: 0 };
    total.added += Number(counted[1]);
    total.removed += Number(counted[2]);
    lines.set(day, total);
  }
  return lines;
}

/** Null when the project is off or has no repository: its lines cannot be read. */
async function readLines(
  link: Link | undefined,
  projectId: string,
  now: Date,
): Promise<Lines | null> {
  if (link === undefined) return null;
  const since = dayOf(new Date(now.getTime() - ACTIVITY_DAYS * dayMs));
  const result = await runGit(
    link,
    projectId,
    `TZ=UTC ${GIT} log --all --since=${since} --format=@%ad --date=format-local:%Y-%m-%d --numstat`,
    15_000,
  ).catch(() => null);
  return result?.exitCode === 0 ? parseNumstat(result.stdout) : null;
}

type Day = ProjectDay & { byMember: Map<string, number> };
type Workers = Map<string, ProjectActivity["workers"][number]>;

/** The days and the workers being tallied. */
class Tally {
  readonly days = new Map<string, Day>();
  readonly workers: Workers = new Map();

  day(date: Date): Day {
    const key = dayOf(date);
    const found = this.days.get(key);
    if (found) return found;
    const created: Day = {
      date: key,
      messages: 0,
      turns: 0,
      tokens: 0,
      workMs: 0,
      topMemberId: null,
      linesAdded: 0,
      linesRemoved: 0,
      byMember: new Map(),
    };
    this.days.set(key, created);
    return created;
  }

  worker(memberId: string) {
    const found = this.workers.get(memberId) ?? {
      memberId,
      workMs: 0,
      turns: 0,
      messages: 0,
    };
    this.workers.set(memberId, found);
    return found;
  }
}

function tallyMessages(db: Database, tally: Tally, ids: string[], from: Date) {
  const rows = db
    .select({ at: message.createdAt, author: message.authorMemberId })
    .from(message)
    .where(and(inArray(message.threadId, ids), gte(message.createdAt, from)))
    .all();
  for (const row of rows) {
    tally.day(row.at).messages += 1;
    tally.worker(row.author).messages += 1;
  }
}

function tallyRuns(db: Database, tally: Tally, ids: string[], from: Date) {
  const rows = db
    .select()
    .from(run)
    .where(and(inArray(run.threadId, ids), gte(run.startedAt, from)))
    .all();
  for (const row of rows) {
    const day = tally.day(row.startedAt);
    const work = row.endedAt
      ? row.endedAt.getTime() - row.startedAt.getTime()
      : 0;
    const used = totals([row]);
    day.turns += 1;
    day.tokens += used.inputTokens + used.outputTokens;
    day.workMs += work;
    day.byMember.set(
      row.agentMemberId,
      (day.byMember.get(row.agentMemberId) ?? 0) + work,
    );
    const who = tally.worker(row.agentMemberId);
    who.turns += 1;
    who.workMs += work;
  }
}

/** Day by day, over about six months: what was said, run, and changed. */
export async function projectActivity(
  db: Database,
  input: { projectId: string; link: Link | undefined; now: Date },
): Promise<ProjectActivity> {
  const { projectId, now } = input;
  const from = new Date(now.getTime() - ACTIVITY_DAYS * dayMs);
  const ids = threadsOf(db, projectId);
  const lines = await readLines(input.link, projectId, now);
  const tally = new Tally();
  tallyMessages(db, tally, ids, from);
  tallyRuns(db, tally, ids, from);
  for (const [date, changed] of lines ?? []) {
    const day = tally.day(new Date(`${date}T12:00:00Z`));
    day.linesAdded = changed.added;
    day.linesRemoved = changed.removed;
  }
  return {
    days: [...tally.days.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ byMember, ...day }) => ({
        ...day,
        topMemberId:
          [...byMember.entries()].sort(([, a], [, b]) => b - a)[0]?.[0] ?? null,
      })),
    workers: [...tally.workers.values()].sort((a, b) => b.workMs - a.workMs),
    linesKnown: lines !== null,
  };
}
