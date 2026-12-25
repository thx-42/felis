import type {
  CreateProjectSession,
  ProjectSession,
  SessionMode,
  SessionResponder,
} from "@felis/shared";
import { eq } from "drizzle-orm";
import { homeOf } from "../agents/seat.ts";
import { requireMember } from "../api/session.ts";
import { openProjectThread } from "../chat/project-thread.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { thread } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { availableDefaultResponder, codeSettingsOf } from "./code-settings.ts";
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
import {
  defaultMode,
  requireCommit,
  requireEditor,
  requireExistingBranch,
  requireResponder,
  type Who,
} from "./session-rules.ts";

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
  responder: SessionResponder | undefined;
  mode: SessionMode;
};

/** The session's thread and row, together or not at all. */
function recordSession(
  db: Database,
  who: Who,
  input: CreateProjectSession,
  placed: Placed,
): string {
  const { id, memberId, branch, base, path, responder, mode } = placed;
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
      responder,
      mode,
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

type BranchPlace = {
  id: string;
  branch: string | null;
  base: string;
  path: string;
};

/** Checks the branch a session takes, then makes its worktree when it has one. */
async function placeBranch(
  link: Link,
  who: Who,
  input: CreateProjectSession,
  ownBranch: boolean,
  prefix: string,
): Promise<BranchPlace> {
  const current = await runGitOrFail(
    link,
    who.projectId,
    `${GIT} branch --show-current`,
  );
  const base = current.stdout.trim() || "main";
  if (input.branch !== undefined) {
    await requireExistingBranch(link, who.projectId, input.branch, base);
  } else if (ownBranch) {
    await requireCommit(link, who.projectId, base);
  }
  const id = newId();
  const branch =
    input.branch ?? (ownBranch ? sessionBranch(input.title, id, prefix) : null);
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
  return { id, branch, base, path };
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
  const settings = codeSettingsOf(db, who.workspaceId);
  const ownBranch = input.ownBranch ?? settings.newSessionBranch === "own";
  const mode =
    input.mode ?? settings.defaultMode ?? defaultMode(db, who.projectId);
  requireEditor(db, who, input.agentMemberId);
  // The default gives way where the agent's home lacks that provider.
  const responder =
    input.responder ??
    availableDefaultResponder(
      db,
      homeOf(db, input.agentMemberId),
      settings.defaultResponder,
    );
  requireResponder(db, input.agentMemberId, responder);
  if (input.cardId) requireSessionCard(db, who.workspaceId, input.cardId);
  const memberId = requireMember(db, who.userId, who.workspaceId).id;
  const { id, branch, base, path } = await placeBranch(
    link,
    who,
    input,
    ownBranch,
    settings.branchPrefix,
  );
  let threadId: string;
  try {
    threadId = recordSession(db, who, input, {
      id,
      memberId,
      branch,
      base,
      path,
      responder,
      mode,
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
