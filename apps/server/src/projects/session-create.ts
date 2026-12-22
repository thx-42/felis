import type {
  CreateProjectSession,
  ProjectSession,
  SessionMode,
  SessionResponder,
} from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { retired } from "../agents/retired.ts";
import { homeOf } from "../agents/seat.ts";
import { requireMember } from "../api/session.ts";
import { openProjectThread } from "../chat/project-thread.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { machine, project, provider, thread } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { agentProjects } from "./agent-rights.ts";
import { shellQuote } from "./project-clone.ts";
import { GIT, type Link, runGit, runGitOrFail } from "./project-git-exec.ts";
import {
  inRepository,
  insertSession,
  sessionBranch,
  sessionOfThread,
  sessionPath,
  worktreeScript,
} from "./project-sessions.ts";
import { noteSessionOpened, requireSessionCard } from "./session-card.ts";
import { WORKSPACE_ROOT } from "./session-link.ts";

type Who = { userId: string; workspaceId: string; projectId: string };

/** Only a working agent that may edit the project leads a session in it. */
function requireEditor(db: Database, who: Who, agentMemberId: string): void {
  if (retired(db, agentMemberId)) {
    throw new AppError("NOT_FOUND", "projects:errors.sessionAgentGone");
  }
  const found = agentProjects(db, who.workspaceId, agentMemberId).find(
    (entry) => entry.project.id === who.projectId,
  );
  if (found?.right !== "edit") {
    throw new AppError(
      "SESSION_AGENT_NO_RIGHT",
      "projects:errors.sessionAgentNoRight",
    );
  }
}

/** A bare model must be one of the providers the agent's home workspace has. */
export function requireResponder(
  db: Database,
  agentMemberId: string,
  responder: SessionResponder | undefined,
): void {
  if (responder?.kind !== "model") return;
  const found = db
    .select({ id: provider.id })
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, homeOf(db, agentMemberId)),
        eq(provider.name, responder.provider),
      ),
    )
    .get();
  if (found === undefined) {
    throw new AppError(
      "SESSION_PROVIDER_UNKNOWN",
      "projects:errors.sessionProviderUnknown",
      { params: { name: responder.provider } },
    );
  }
}

/** Supervised where nothing isolates the agent from the person's files; else edits accepted (D-176). */
function defaultMode(db: Database, projectId: string): SessionMode {
  const row = db
    .select({ description: machine.description })
    .from(project)
    .innerJoin(machine, eq(machine.id, project.machineId))
    .where(eq(project.id, projectId))
    .get();
  return row?.description?.isolation === "folder" ? "supervised" : "edits";
}

/** The first commit of a folder that holds nothing yet; anything in it is the person's to commit. */
const firstCommit = [
  `[ -z "$(ls -A | grep -v '^\\.git$')" ]`,
  "git -c user.name=felis -c user.email=felis@localhost commit -q --allow-empty -m 'Départ'",
].join(" && ");

/** A branch of its own starts from a commit: a new repository has none yet. */
async function requireCommit(link: Link, projectId: string, base: string) {
  const found = await runGit(
    link,
    projectId,
    `${GIT} rev-parse --verify --quiet ${shellQuote(`${base}^{commit}`)} || { ${firstCommit}; }`,
  );
  if (found.exitCode !== 0) {
    throw new AppError("SESSION_NO_COMMIT", "projects:errors.sessionNoCommit", {
      params: { base },
    });
  }
}

/** A session may take a branch that exists, unless the project has it checked out. */
async function requireExistingBranch(
  link: Link,
  projectId: string,
  branch: string,
  current: string,
) {
  const found = await runGit(
    link,
    projectId,
    `${GIT} rev-parse --verify --quiet ${shellQuote(`refs/heads/${branch}`)}`,
  );
  if (found.exitCode !== 0) {
    throw new AppError(
      "SESSION_BRANCH_UNKNOWN",
      "projects:errors.sessionBranchUnknown",
      { params: { branch } },
    );
  }
  if (branch === current) {
    throw new AppError(
      "SESSION_BRANCH_CURRENT",
      "projects:errors.sessionBranchCurrent",
      { params: { branch } },
    );
  }
}

/** A thread of the project's room, beside its main conversation. */
function newThread(
  db: Database,
  who: Who,
  input: { title: string; memberId: string; titled: boolean },
): string {
  const main = openProjectThread(db, who);
  const room = db
    .select({ channelId: thread.channelId })
    .from(thread)
    .where(eq(thread.id, main))
    .get();
  if (room === undefined) throw new Error(`Project thread ${main} vanished`);
  const id = newId();
  db.insert(thread)
    .values({
      id,
      channelId: room.channelId,
      title: input.title,
      isMain: false,
      titled: input.titled,
      createdByMemberId: input.memberId,
      createdAt: new Date(),
    })
    .run();
  return id;
}

type Placed = {
  id: string;
  memberId: string;
  branch: string | null;
  base: string;
  path: string;
};

/** The session's thread and row, together or not at all. */
function recordSession(
  db: Database,
  who: Who,
  input: CreateProjectSession,
  placed: Placed,
): string {
  const { id, memberId, branch, base, path } = placed;
  return db.transaction(() => {
    // A card's session keeps the card's title; others are named by the exchange.
    const titled = input.cardId !== undefined;
    const created = newThread(db, who, {
      title: input.title,
      memberId,
      titled,
    });
    insertSession(db, {
      id,
      projectId: who.projectId,
      threadId: created,
      agentMemberId: input.agentMemberId,
      createdByMemberId: memberId,
      branch,
      baseBranch: base,
      path,
      responder: input.responder,
      mode: input.mode ?? defaultMode(db, who.projectId),
      cardId: input.cardId,
      now: new Date(),
    });
    if (input.cardId) {
      noteSessionOpened(db, {
        workspaceId: who.workspaceId,
        memberId,
        cardId: input.cardId,
        title: input.title,
      });
    }
    return created;
  });
}

/**
 * Opens a session (D-172): a thread of the project's room led by an agent,
 * in a worktree on a branch of its own unless it works on the current one.
 */
export async function createSession(
  db: Database,
  link: Link,
  who: Who,
  input: CreateProjectSession,
): Promise<ProjectSession> {
  requireEditor(db, who, input.agentMemberId);
  requireResponder(db, input.agentMemberId, input.responder);
  if (input.cardId) requireSessionCard(db, who.workspaceId, input.cardId);
  const memberId = requireMember(db, who.userId, who.workspaceId).id;
  const current = await runGitOrFail(
    link,
    who.projectId,
    `${GIT} branch --show-current`,
  );
  const base = current.stdout.trim() || "main";
  if (input.branch !== undefined) {
    await requireExistingBranch(link, who.projectId, input.branch, base);
  } else if (input.ownBranch) {
    await requireCommit(link, who.projectId, base);
  }
  const id = newId();
  const branch =
    input.branch ?? (input.ownBranch ? sessionBranch(input.title, id) : null);
  const path = branch === null ? WORKSPACE_ROOT : sessionPath(id);
  // The worktree first: a refused one leaves no thread behind.
  if (branch !== null) {
    await runGitOrFail(
      link,
      who.projectId,
      worktreeScript({
        branch,
        path,
        base,
        existing: input.branch !== undefined,
      }),
    );
  }
  let threadId: string;
  try {
    threadId = recordSession(db, who, input, {
      id,
      memberId,
      branch,
      base,
      path,
    });
  } catch (error) {
    // Nothing of this try stays: its folder, and the branch it made.
    if (branch !== null) {
      await runGit(
        link,
        who.projectId,
        [
          `${GIT} worktree remove --force ${shellQuote(inRepository(path))}`,
          ...(input.branch === undefined
            ? [`${GIT} branch -D ${shellQuote(branch)}`]
            : []),
        ].join("; "),
      );
    }
    throw error;
  }
  const session = sessionOfThread(db, threadId);
  if (session === undefined) throw new Error(`Session ${id} vanished`);
  return session;
}

/**
 * « /new » in a session (D-184): another session of the same project with the
 * same defaults, who answers, the mode, and a branch of its own if this one
 * has one. It starts from the project's current branch, not from this session.
 */
export function nextSession(
  db: Database,
  link: Link,
  who: Who,
  from: ProjectSession,
): Promise<ProjectSession> {
  return createSession(db, link, who, {
    agentMemberId: from.agentMemberId,
    ownBranch: from.branch !== null,
    title: translate(
      workspaceLocale(db, who.workspaceId),
      "projects:sessions.newTitle",
    ),
    responder: from.responder,
    mode: from.mode,
  });
}
