import type { ProjectSession, ProjectSessionReview } from "@felis/shared";
import { AppError } from "../errors.ts";
import { shellQuote } from "./project-clone.ts";
import {
  GIT,
  gitFailed,
  type Link,
  runGit,
  runGitOrFail,
} from "./project-git-exec.ts";
import { inRepository } from "./project-sessions.ts";

/** Exit codes of the merge script, each a known refusal. */
const NOT_ON_BASE = 3;
const BASE_CHANGED = 4;
const CONFLICT = 5;
const WORK_UNCOMMITTED = 6;
const MERGE_FAILED = 7;
const HEAD_MOVED = 8;
const LOCAL_DATA = 9;

/** Ignored files a build makes again: removing them loses nothing. */
const regenerable =
  "(^|/)(node_modules|dist|build|out|target|coverage|\\.next|\\.nuxt|\\.turbo|\\.cache|\\.venv|venv|__pycache__)(/|$)|\\.pyc$";

type Branched = ProjectSession & { branch: string };

function branched(session: ProjectSession): Branched {
  if (session.branch === null) {
    throw new AppError("SESSION_NO_BRANCH", "projects:errors.sessionNoBranch");
  }
  return { ...session, branch: session.branch };
}

/**
 * `git diff --numstat -z` records: added, removed, then the path, or for a
 * rename an empty path followed by the source and the destination. NUL
 * separated, so names keep their spaces, tabs and accents.
 */
function filesOf(numstat: string): ProjectSessionReview["files"] {
  const fields = numstat.split("\0");
  const files: ProjectSessionReview["files"] = [];
  for (let index = 0; index < fields.length; index += 1) {
    const [added, removed, path] = (fields[index] ?? "").split("\t");
    if (path === undefined) continue;
    const counts = {
      added: Number.parseInt(added ?? "", 10) || 0,
      removed: Number.parseInt(removed ?? "", 10) || 0,
    };
    if (path !== "") {
      files.push({ path, ...counts });
      continue;
    }
    const from = fields[index + 1] ?? "";
    const to = fields[index + 2] ?? "";
    index += 2;
    files.push({ path: to, from, ...counts });
  }
  return files;
}

/**
 * What merging a session would bring (D-172): its files, its commits, and
 * the files that would conflict. `git merge-tree` answers without touching
 * the repository or its working files.
 */
export async function reviewSession(
  link: Link,
  session: ProjectSession,
): Promise<ProjectSessionReview> {
  const { branch, baseBranch, projectId } = branched(session);
  const [base, head] = [shellQuote(baseBranch), shellQuote(branch)];
  const diff = await runGitOrFail(
    link,
    projectId,
    `${GIT} diff --numstat -z ${base}...${head}`,
  );
  const count = await runGitOrFail(
    link,
    projectId,
    `${GIT} rev-list --count ${base}..${head}`,
  );
  const tree = await runGit(
    link,
    projectId,
    `${GIT} merge-tree --write-tree --name-only ${base} ${head}`,
  );
  if (tree.exitCode !== 0 && tree.exitCode !== 1) throw gitFailed(tree);
  // On a conflict, the tree's id comes first, then the files, then a blank line.
  const pending = await runGitOrFail(
    link,
    projectId,
    `${GIT} -C ${shellQuote(inRepository(session.path))} status --porcelain --untracked-files=all`,
  );
  const conflicts =
    tree.exitCode === 1
      ? (tree.stdout.split("\n\n")[0] ?? "")
          .split("\n")
          .slice(1)
          .filter((line) => line !== "")
      : [];
  return {
    files: filesOf(diff.stdout),
    commits: Number.parseInt(count.stdout.trim(), 10) || 0,
    conflicts,
    uncommitted: pending.stdout
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => line.slice(3)),
  };
}

/**
 * Merges the session's branch into its base, in the repository, then takes
 * its worktree away, and its branch when asked. The repository must be on the
 * base branch, and neither it nor the worktree may hold uncommitted work, which
 * removing the worktree would destroy; a conflict leaves everything as it was.
 */
export async function mergeSession(
  link: Link,
  session: ProjectSession,
  dropBranch: boolean,
): Promise<void> {
  const { branch, baseBranch, path, projectId } = branched(session);
  const [base, head] = [shellQuote(baseBranch), shellQuote(branch)];
  const worktree = shellQuote(inRepository(path));
  const script = [
    `[ "$(git branch --show-current)" = ${base} ] || exit ${NOT_ON_BASE}`,
    `git diff --quiet && git diff --cached --quiet || exit ${BASE_CHANGED}`,
    `[ -z "$(${GIT} -C ${worktree} status --porcelain)" ] || exit ${WORK_UNCOMMITTED}`,
    // The session's folder must still be on its branch: a commit made off it
    // would not be merged, then lost with the folder.
    `[ "$(${GIT} -C ${worktree} symbolic-ref -q HEAD)" = ${shellQuote(`refs/heads/${branch}`)} ] || exit ${HEAD_MOVED}`,
    // Ignored files someone put there by hand go with the folder: say which.
    // A wholly ignored folder shows as one line, so node_modules is not walked.
    `kept=$(${GIT} -C ${worktree} status --porcelain --ignored | sed -n 's/^!! //p' | grep -Ev '${regenerable}')`,
    `[ -z "$kept" ] || { printf '%s\\n' "$kept"; exit ${LOCAL_DATA}; }`,
    // Only unmerged files make a conflict: an untracked file in the way is
    // reported with git's own words.
    `${GIT} merge --no-ff --no-edit ${head} || { u=$(git ls-files -u); git merge --abort 2>/dev/null; [ -n "$u" ] && exit ${CONFLICT}; exit ${MERGE_FAILED}; }`,
    `${GIT} worktree remove --force ${worktree}`,
    ...(dropBranch ? [`${GIT} branch -D ${head}`] : []),
  ].join("\n");
  const result = await runGit(link, projectId, script, 60_000);
  if (result.exitCode === 0) return;
  const params = { base: baseBranch };
  if (result.exitCode === NOT_ON_BASE) {
    throw new AppError(
      "SESSION_NOT_ON_BASE",
      "projects:errors.sessionNotOnBase",
      { params },
    );
  }
  if (result.exitCode === BASE_CHANGED) {
    throw new AppError(
      "SESSION_BASE_CHANGED",
      "projects:errors.sessionBaseChanged",
      { params },
    );
  }
  if (result.exitCode === WORK_UNCOMMITTED) {
    throw new AppError(
      "SESSION_UNCOMMITTED",
      "projects:errors.sessionUncommitted",
    );
  }
  if (result.exitCode === HEAD_MOVED) {
    throw new AppError(
      "SESSION_HEAD_MOVED",
      "projects:errors.sessionHeadMoved",
      {
        params: { branch },
      },
    );
  }
  if (result.exitCode === LOCAL_DATA) {
    const files = result.stdout.trim().split("\n").slice(0, 10).join(", ");
    throw new AppError(
      "SESSION_LOCAL_DATA",
      "projects:errors.sessionLocalData",
      {
        params: { files },
      },
    );
  }
  if (result.exitCode === CONFLICT) {
    throw new AppError("SESSION_CONFLICT", "projects:errors.sessionConflict", {
      params,
    });
  }
  throw gitFailed(result);
}

/** Ends a session without merging: its worktree goes, its branch stays unless asked. */
export async function dropSessionWorktree(
  link: Link,
  session: ProjectSession,
  dropBranch: boolean,
): Promise<void> {
  const { branch, path, projectId } = branched(session);
  await runGitOrFail(
    link,
    projectId,
    [
      `${GIT} worktree remove --force ${shellQuote(inRepository(path))}`,
      ...(dropBranch ? [`${GIT} branch -D ${shellQuote(branch)}`] : []),
    ].join(" && "),
  );
}
