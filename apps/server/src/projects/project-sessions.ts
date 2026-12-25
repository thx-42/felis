import {
  defaultBranchPrefix,
  type ProjectSession,
  projectSessionSchema,
  type SessionMode,
  type SessionResponder,
} from "@felis/shared";
import { desc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { projectSession, run, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { shellQuote } from "./project-clone.ts";

type SessionRow = typeof projectSession.$inferSelect;

/** A Git branch name for a session: the space's prefix, the title's slug and the id's first four. */
export function sessionBranch(
  title: string,
  id: string,
  prefix = defaultBranchPrefix,
): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const stem = slug === "" ? "travail" : slug;
  return `${prefix}${stem}-${id.slice(0, 4).toLowerCase()}`;
}

/** Where a session works in the container: a Git worktree of its own. */
export function sessionPath(id: string): string {
  return `/workspace/.felis/sessions/${id}`;
}

/** The bash script that makes a session's worktree, ignoring it in Git. */
/**
 * A session's folder as Git commands name it: relative to the repository,
 * since each machine places /workspace where it wants (D-174).
 */
export function inRepository(path: string): string {
  const root = "/workspace/";
  return path.startsWith(root) ? path.slice(root.length) : path;
}

export function worktreeScript(input: {
  branch: string;
  path: string;
  base: string;
  /** The branch exists already: the worktree takes it instead of making it. */
  existing?: boolean;
}): string {
  return [
    "set -e",
    'exclude=".git/info/exclude"',
    "mkdir -p .git/info",
    'touch "$exclude"',
    'grep -qxF ".felis/" "$exclude" || echo ".felis/" >> "$exclude"',
    input.existing
      ? `git worktree add ${shellQuote(inRepository(input.path))} ${shellQuote(input.branch)}`
      : `git worktree add -b ${shellQuote(input.branch)} ${shellQuote(inRepository(input.path))} ${shellQuote(input.base)}`,
  ].join("\n");
}

export function insertSession(
  db: Database,
  input: {
    id: string;
    projectId: string;
    threadId: string;
    agentMemberId: string;
    createdByMemberId: string | null;
    branch: string | null;
    baseBranch: string;
    path: string;
    responder?: SessionResponder | undefined;
    mode: SessionMode;
    cardId?: string | undefined;
    now: Date;
  },
): void {
  db.insert(projectSession)
    .values({
      id: input.id,
      projectId: input.projectId,
      threadId: input.threadId,
      agentMemberId: input.agentMemberId,
      createdByMemberId: input.createdByMemberId,
      branch: input.branch,
      baseBranch: input.baseBranch,
      path: input.path,
      ...responderColumns(input.responder),
      mode: input.mode,
      cardId: input.cardId ?? null,
      createdAt: input.now,
    })
    .run();
}

/** The three columns that hold a bare model as the responder, or all empty. */
function responderColumns(responder: SessionResponder | undefined) {
  if (responder?.kind !== "model") {
    return {
      responderProvider: null,
      responderModel: null,
      responderEffort: null,
    };
  }
  return {
    responderProvider: responder.provider,
    responderModel: responder.model,
    responderEffort: responder.effort ?? null,
  };
}

/** Changes what the session may do without asking (D-176). */
export function setMode(db: Database, id: string, mode: SessionMode): void {
  db.update(projectSession)
    .set({ mode })
    .where(eq(projectSession.id, id))
    .run();
}

/** Changes who answers in a session; the agent stays its identity (D-175). */
export function setResponder(
  db: Database,
  id: string,
  responder: SessionResponder,
): void {
  db.update(projectSession)
    .set(responderColumns(responder))
    .where(eq(projectSession.id, id))
    .run();
}

function responderOf(row: SessionRow): SessionResponder {
  if (row.responderProvider === null || row.responderModel === null) {
    return { kind: "agent" };
  }
  return {
    kind: "model",
    provider: row.responderProvider,
    model: row.responderModel,
    ...(row.responderEffort !== null && { effort: row.responderEffort }),
  };
}

type Activity = ProjectSession["activity"];

/** Which sessions have a turn running or waiting for a human, by thread (D-186). */
function activityOf(db: Database, threadIds: string[]): Map<string, Activity> {
  const found = new Map<string, Activity>();
  if (threadIds.length === 0) return found;
  const rows = db
    .select({ threadId: run.threadId, status: run.status })
    .from(run)
    .where(inArray(run.threadId, threadIds))
    .all();
  for (const { threadId, status } of rows) {
    if (status === "waiting") found.set(threadId, "waiting");
    else if (status === "running" && found.get(threadId) !== "waiting") {
      found.set(threadId, "working");
    }
  }
  return found;
}

function toProjectSession(
  row: SessionRow,
  title: string,
  activity: Activity,
): ProjectSession {
  return projectSessionSchema.parse({
    id: row.id,
    projectId: row.projectId,
    threadId: row.threadId,
    agentMemberId: row.agentMemberId,
    title,
    branch: row.branch,
    baseBranch: row.baseBranch,
    path: row.path,
    state: row.state,
    responder: responderOf(row),
    mode: row.mode,
    activity,
    cardId: row.cardId,
    createdAt: row.createdAt.toISOString(),
  });
}

function sessionQuery(db: Database) {
  return db
    .select({ session: projectSession, title: thread.title })
    .from(projectSession)
    .innerJoin(thread, eq(thread.id, projectSession.threadId));
}

/** A project's sessions, the newest first, with their thread's title. */
export function sessionsOf(db: Database, projectId: string): ProjectSession[] {
  const rows = sessionQuery(db)
    .where(eq(projectSession.projectId, projectId))
    .orderBy(desc(projectSession.createdAt), desc(projectSession.id))
    .all();
  const busy = activityOf(
    db,
    rows.map(({ session }) => session.threadId),
  );
  return rows.map(({ session, title }) =>
    toProjectSession(session, title, busy.get(session.threadId) ?? "idle"),
  );
}

/** The session a thread is, if it is one. */
export function sessionOfThread(
  db: Database,
  threadId: string,
): ProjectSession | undefined {
  const found = sessionQuery(db)
    .where(eq(projectSession.threadId, threadId))
    .get();
  if (found === undefined) return undefined;
  const busy = activityOf(db, [threadId]).get(threadId) ?? "idle";
  return toProjectSession(found.session, found.title, busy);
}

/** Ends an active session; a session already over cannot end twice. */
export function endSession(
  db: Database,
  id: string,
  state: "merged" | "closed",
  now: Date,
): void {
  const row = db
    .select({ state: projectSession.state })
    .from(projectSession)
    .where(eq(projectSession.id, id))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.notFound");
  if (row.state !== "active") {
    throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
  }
  db.update(projectSession)
    .set({ state, endedAt: now })
    .where(eq(projectSession.id, id))
    .run();
}
