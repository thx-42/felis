import type { ProjectSession, SessionChange } from "@felis/shared";
import { inArray } from "drizzle-orm";
import type { SpawnerLink } from "../computers/link.ts";
import type { Database } from "../db/database.ts";
import { run } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { Pricing } from "../providers/pricing.ts";
import { threadCosts } from "../providers/spend.ts";
import { shellQuote } from "./project-clone.ts";
import { GIT, runGit } from "./project-git-exec.ts";
import { sessionsOf } from "./project-sessions.ts";
import { sessionDiffFiles } from "./session-diff.ts";
import { sessionLink } from "./session-link.ts";

/** Short enough that a new turn shows, long enough that the list never waits on Git. */
const CACHE_TTL_MS = 5_000;
/** The grouped answer, kept per project until it is stale. */
const cache = new Map<string, { at: number; changes: SessionChange[] }>();
/** What a conversation changed when it ended, before its worktree went away. */
const remembered = new Map<string, Stats | null>();

type Link = Pick<SpawnerLink, "request" | "connected">;
type Stats = { added: number; removed: number; files: number };

const zero = (): Stats => ({ added: 0, removed: 0, files: 0 });

/** Sums `git diff --numstat -z`: NUL-separated records, renames as two paths. */
export function sumNumstat(stdout: string): Stats {
  const fields = stdout.split("\0");
  const total = zero();
  for (let index = 0; index < fields.length; index += 1) {
    const [added, removed, path] = (fields[index] ?? "").split("\t");
    if (path === undefined) continue;
    total.files += 1;
    total.added += Number.parseInt(added ?? "", 10) || 0;
    total.removed += Number.parseInt(removed ?? "", 10) || 0;
    // A rename has an empty path followed by the source and destination.
    if (path === "") index += 2;
  }
  return total;
}

/** `refs/heads/<name>` and `refs/pull/<n>/head`: branch tips and known pull requests. */
async function refsOf(
  link: Link,
  projectId: string,
): Promise<{ heads: Map<string, string>; pulls: Map<string, number> }> {
  const heads = new Map<string, string>();
  const pulls = new Map<string, number>();
  const found = await runGit(
    link,
    projectId,
    `${GIT} for-each-ref --format='%(refname) %(objectname)' refs/heads refs/pull`,
  );
  if (found.exitCode !== 0) return { heads, pulls };
  for (const row of found.stdout.split("\n")) {
    const [ref = "", hash = ""] = row.split(" ");
    if (hash === "") continue;
    if (ref.startsWith("refs/heads/")) heads.set(ref.slice(11), hash);
    else {
      const pull = /^refs\/pull\/(\d+)\/head$/.exec(ref);
      if (pull) pulls.set(hash, Number(pull[1]));
    }
  }
  return { heads, pulls };
}

async function diffRefs(
  link: Link,
  projectId: string,
  from: string,
  to: string,
): Promise<Stats | null> {
  const found = await runGit(
    link,
    projectId,
    `${GIT} diff --numstat -z ${shellQuote(from)} ${shellQuote(to)}`,
  );
  return found.exitCode === 0 ? sumNumstat(found.stdout) : null;
}

/** The branch from where it left its base, when the branch still exists. */
async function branchStats(
  link: Link,
  projectId: string,
  session: ProjectSession,
): Promise<Stats | null> {
  if (session.branch === null) return null;
  const base = await runGit(
    link,
    projectId,
    `${GIT} merge-base ${shellQuote(session.baseBranch)} ${shellQuote(session.branch)}`,
  );
  if (base.exitCode !== 0) return null;
  return diffRefs(link, projectId, base.stdout.trim(), session.branch);
}

/** The last checkpoint's tree against the base before the first turn. */
async function checkpointStats(
  link: Link,
  projectId: string,
  sessionId: string,
): Promise<Stats | null> {
  const prefix = `refs/felis/turns/${sessionId}/`;
  const refs = await runGit(
    link,
    projectId,
    `${GIT} for-each-ref --format='%(refname)' ${shellQuote(prefix)}`,
  );
  if (refs.exitCode !== 0) return null;
  const turns = refs.stdout
    .split("\n")
    .map((ref) => Number(ref.slice(prefix.length)))
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b);
  const first = turns[0];
  const last = turns.at(-1);
  if (first === undefined || last === undefined) return null;
  const root = await runGit(
    link,
    projectId,
    `${GIT} rev-parse --verify --quiet ${shellQuote(`${prefix}${first}^`)}`,
  );
  if (root.exitCode !== 0) return null;
  return diffRefs(link, projectId, root.stdout.trim(), `${prefix}${last}`);
}

/** What the working tree or branch of an active session changed. */
async function activeStats(
  link: Link,
  session: ProjectSession,
): Promise<Stats> {
  const files = await sessionDiffFiles(link, session, { scope: "branch" });
  return files.reduce<Stats>(
    (total, file) => ({
      added: total.added + file.added,
      removed: total.removed + file.removed,
      files: total.files + 1,
    }),
    zero(),
  );
}

async function statsOf(
  link: Link,
  session: ProjectSession,
): Promise<Stats | null> {
  if (session.state === "active") {
    return (
      (await activeStats(sessionLink(link, session.path), session)) ??
      (await checkpointStats(link, session.projectId, session.id))
    );
  }
  return (
    (await branchStats(link, session.projectId, session)) ??
    (await checkpointStats(link, session.projectId, session.id))
  );
}

/** Keeps what a conversation changed just before its worktree is removed. */
export async function rememberSessionStats(
  link: Link,
  session: ProjectSession,
): Promise<void> {
  try {
    const stats = await activeStats(sessionLink(link, session.path), session);
    remembered.set(session.id, stats);
  } catch (error) {
    if (
      error instanceof AppError &&
      (error.code === "GIT_FAILED" || error.code === "GIT_NO_REPOSITORY")
    ) {
      return;
    }
    throw error;
  }
}

/** Unreadable worktree or branch is an unmeasured row, never a broken list. */
async function safeStats(
  link: Link,
  session: ProjectSession,
): Promise<Stats | null> {
  try {
    return await statsOf(link, session);
  } catch (error) {
    if (
      error instanceof AppError &&
      (error.code === "GIT_FAILED" || error.code === "GIT_NO_REPOSITORY")
    ) {
      return null;
    }
    throw error;
  }
}

/** How long the runs of each conversation took, in milliseconds. */
function durationsOf(
  db: Database,
  sessions: readonly ProjectSession[],
  now: number,
): Map<string, number> {
  const result = new Map<string, number>();
  const threadIds = sessions.map((session) => session.threadId);
  if (threadIds.length === 0) return result;
  const rows = db
    .select({
      threadId: run.threadId,
      startedAt: run.startedAt,
      endedAt: run.endedAt,
    })
    .from(run)
    .where(inArray(run.threadId, threadIds))
    .all();
  for (const row of rows) {
    const end = row.endedAt?.getTime() ?? now;
    const took = Math.max(0, end - row.startedAt.getTime());
    result.set(row.threadId, (result.get(row.threadId) ?? 0) + took);
  }
  return result;
}

/** An ended conversation changes no more: Git is asked once. */
async function statsOnce(
  link: Link | null,
  session: ProjectSession,
): Promise<Stats | null> {
  const kept = remembered.get(session.id);
  if (kept !== undefined) return kept;
  if (link === null) return null;
  const stats = await safeStats(link, session);
  if (session.state !== "active") remembered.set(session.id, stats);
  return stats;
}

async function computeChanges(
  db: Database,
  pricing: Pricing | undefined,
  link: Link | null,
  projectId: string,
  now: number,
): Promise<SessionChange[]> {
  const sessions = sessionsOf(db, projectId);
  const durations = durationsOf(db, sessions, now);
  const costs = threadCosts(
    db,
    sessions.map(({ threadId }) => threadId),
    pricing,
  );
  const refs: { heads: Map<string, string>; pulls: Map<string, number> } =
    link === null
      ? { heads: new Map<string, string>(), pulls: new Map<string, number>() }
      : await refsOf(link, projectId);
  const changes: SessionChange[] = [];
  for (const session of sessions) {
    const stats = await statsOnce(link, session);
    const head =
      session.branch === null ? undefined : refs.heads.get(session.branch);
    const pull = head === undefined ? undefined : refs.pulls.get(head);
    changes.push({
      sessionId: session.id,
      added: stats?.added ?? 0,
      removed: stats?.removed ?? 0,
      files: stats?.files ?? 0,
      measured: stats !== null,
      pullRequest: pull ?? null,
      durationMs: durations.get(session.threadId) ?? 0,
      cost: costs.get(session.threadId) ?? null,
    });
  }
  return changes;
}

/** The grouped changes of a project: one short cache, one Git pass per session. */
export async function projectSessionChanges(
  db: Database,
  pricing: Pricing | undefined,
  link: Link | null,
  projectId: string,
  now = Date.now(),
): Promise<SessionChange[]> {
  const found = cache.get(projectId);
  if (found !== undefined && now - found.at < CACHE_TTL_MS)
    return found.changes;
  const changes = await computeChanges(db, pricing, link, projectId, now);
  cache.set(projectId, { at: now, changes });
  return changes;
}

/** A fresh read after a change; the next grouped request computes it again. */
export function forgetSessionChanges(projectId: string): void {
  cache.delete(projectId);
}
