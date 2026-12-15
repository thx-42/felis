import type { Locale } from "@felis/shared";
import type { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { enteredRun } from "../guard/entered.ts";
import { translate } from "../i18n/i18n.ts";
import type { ProjectAgents } from "../projects/project-agents.ts";
import { shellQuote } from "../projects/project-clone.ts";
import {
  GIT,
  type Link,
  runGit,
  runGitOrFail,
} from "../projects/project-git-exec.ts";
import { gitRemote, gitRemoteTarget } from "../projects/project-git-remote.ts";
import { gitCheckout } from "../projects/project-git-write.ts";
import type { Job } from "./execute.ts";
import type { projectToolInputs } from "./project-inputs.ts";
import { plain, type ToolOutcome } from "./tool-outcome.ts";

type Inputs = typeof projectToolInputs;

export type GitToolContext = {
  db: Database;
  job: Job;
  projects: ProjectAgents;
  link: Link;
  projectId: string;
  locale: Locale;
};

export async function runGitBranch(
  context: GitToolContext,
  input: z.infer<Inputs["git_branch"]>,
): Promise<ToolOutcome> {
  const { link, projectId, locale } = context;
  await gitCheckout(link, projectId, {
    branch: input.branch,
    create: input.create ?? false,
  });
  return plain(
    translate(locale, "runs:projectTools.switched", { branch: input.branch }),
  );
}

const count = async (link: Link, projectId: string, range: string) =>
  Number(
    (
      await runGitOrFail(link, projectId, `${GIT} rev-list --count ${range}`)
    ).stdout.trim(),
  );

/**
 * Undoes commits nobody else has: `target` must be an ancestor of HEAD, and
 * no commit between them may be on a remote branch. Never `--hard` (D-141).
 */
export async function runGitReset(
  context: GitToolContext,
  input: z.infer<Inputs["git_reset"]>,
): Promise<ToolOutcome> {
  const { link, projectId, locale } = context;
  const target = shellQuote(input.target);
  const ancestor = await runGit(
    link,
    projectId,
    `${GIT} merge-base --is-ancestor ${target} HEAD`,
  );
  if (ancestor.exitCode !== 0) {
    throw new AppError("GIT_RESET_REFUSED", "runs:errors.resetNotAncestor", {
      params: { target: input.target },
    });
  }
  const undone = await count(link, projectId, `${target}..HEAD`);
  const local = await count(link, projectId, `${target}..HEAD --not --remotes`);
  if (local !== undone) {
    throw new AppError("GIT_RESET_REFUSED", "runs:errors.resetPushed");
  }
  await runGitOrFail(
    link,
    projectId,
    `${GIT} reset -q --${input.mode} ${target}`,
  );
  return plain(
    translate(locale, "runs:projectTools.reset", {
      target: input.target,
      count: undone,
    }),
  );
}

/**
 * Pushes as a human's click would (D-154): the Git access the push asks for
 * is granted on behalf of the human who started the agent's work. Without one,
 * nothing is pushed.
 */
export async function runGitPush(
  context: GitToolContext,
): Promise<ToolOutcome> {
  const { db, job, projects, link, projectId, locale } = context;
  const { requester } = enteredRun(db, job);
  if (requester === null) {
    throw new AppError("GIT_PUSH_NO_HUMAN", "runs:errors.pushNoHuman");
  }
  try {
    const remote = await gitRemoteTarget(db, link, projectId);
    if (remote !== null) {
      projects.gitAccess?.preApprove({
        projectId,
        userId: requester,
        ...remote,
      });
    }
    await gitRemote(link, projectId, "push");
  } finally {
    projects.gitAccess?.revokePreApprove(projectId, requester);
  }
  return plain(translate(locale, "runs:projectTools.pushed"));
}
