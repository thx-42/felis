import { posix } from "node:path";
import type { Locale, Project, ProjectToolName } from "@felis/shared";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import type { ProjectAgents } from "../projects/project-agents.ts";
import { projectTree } from "../projects/project-files.ts";
import { searchProject } from "../projects/project-search.ts";
import { sessionOfThread } from "../projects/project-sessions.ts";
import { sessionLink, WORKSPACE_ROOT } from "../projects/session-link.ts";
import type { Job } from "./execute.ts";
import { runEdit, runRead } from "./file-tools.ts";
import { runApplyPatch } from "./patch-apply.ts";
import {
  type GitToolContext,
  runGitBranch,
  runGitPush,
  runGitReset,
} from "./project-git-tools.ts";
import { projectToolInputs } from "./project-inputs.ts";
import { cut, plain, runCommand, type ToolOutcome } from "./tool-outcome.ts";

/** At most this many paths or matches go back to the model. */
const listed = 500;

/** `root`: the folder the agent works in, its session's worktree or the repository. */
type Context = GitToolContext & { target: Project; root: string };
type Runner = (context: Context, input: unknown) => Promise<ToolOutcome>;

const computer = (context: Context) =>
  context.projects.computerOf(context.target, context.root);

function list(lines: string[], empty: string, locale: Locale): ToolOutcome {
  if (lines.length === 0) return plain(empty);
  const more =
    lines.length > listed
      ? `\n${translate(locale, "runs:projectTools.moreResults")}`
      : "";
  const text = `${lines.slice(0, listed).join("\n")}${more}`;
  return {
    forModel: text,
    display: cut(text, locale),
    exitCode: null,
    failed: false,
  };
}

const runners: Record<ProjectToolName, Runner> = {
  project_bash: (context, raw) => {
    const input = projectToolInputs.project_bash.parse(raw);
    const timeoutMs = (input.timeoutSeconds ?? 120) * 1000;
    const command = { command: input.command, cwd: input.cwd, timeoutMs };
    return runCommand(computer(context), "", command, context.locale);
  },
  project_read_file: (context, raw) =>
    runRead(
      computer(context),
      "",
      projectToolInputs.project_read_file.parse(raw),
      context.locale,
    ),
  project_write_file: async (context, raw) => {
    const input = projectToolInputs.project_write_file.parse(raw);
    const written = await computer(context).writeFile("", input);
    return plain(
      translate(context.locale, "runs:tools.bytesWritten", {
        bytes: written.bytes,
        path: input.path,
      }),
    );
  },
  project_edit_file: (context, raw) =>
    runEdit(
      computer(context),
      "",
      projectToolInputs.project_edit_file.parse(raw),
      context.locale,
    ),
  project_apply_patch: (context, raw) =>
    runApplyPatch(
      computer(context),
      projectToolInputs.project_apply_patch.parse(raw).patch,
      context.locale,
    ),
  project_glob: async (context, raw) => {
    const { pattern } = projectToolInputs.project_glob.parse(raw);
    const tree = await projectTree(context.link, context.projectId);
    const found = tree.files.filter((path) => posix.matchesGlob(path, pattern));
    const empty = translate(context.locale, "runs:projectTools.noFile");
    return list(found, empty, context.locale);
  },
  project_grep: async (context, raw) => {
    const input = projectToolInputs.project_grep.parse(raw);
    const found = await searchProject(
      context.link,
      context.projectId,
      input.query,
      {
        regex: input.regex ?? false,
        caseSensitive: input.caseSensitive ?? false,
      },
    );
    const lines = found.matches.map(
      (match) => `${match.path}:${match.line}:${match.column}: ${match.text}`,
    );
    const empty = translate(context.locale, "runs:projectTools.noMatch");
    return list(lines, empty, context.locale);
  },
  git_branch: (context, raw) =>
    runGitBranch(context, projectToolInputs.git_branch.parse(raw)),
  git_reset: (context, raw) =>
    runGitReset(context, projectToolInputs.git_reset.parse(raw)),
  git_push: (context) => runGitPush(context),
};

/** Runs an allowed call in the project, once the agent's turn there came. */
export async function runProjectTool(
  input: {
    db: Database;
    job: Job;
    projects: ProjectAgents;
    target: Project;
    locale: Locale;
  },
  call: { toolName: ProjectToolName; input: unknown },
): Promise<ToolOutcome> {
  const { projects, target } = input;
  const { root, place } = placeOf(input.db, input.job.threadId, target.id);
  const link = sessionLink(projects.linkOf(target), root);
  await projects.take(place, input.job.agentMemberId);
  const context: Context = { ...input, link, projectId: target.id, root };
  return runners[call.toolName](context, call.input);
}

/**
 * Where a turn works in a project (D-172): the worktree of the session its
 * thread is, with a line of its own when it has its own branch; anywhere
 * else, the repository and the project's line.
 */
function placeOf(
  db: Database,
  threadId: string,
  projectId: string,
): { root: string; place: string } {
  const session = sessionOfThread(db, threadId);
  if (session === undefined || session.projectId !== projectId) {
    return { root: WORKSPACE_ROOT, place: projectId };
  }
  if (session.state !== "active") {
    throw new AppError("SESSION_ENDED", "projects:errors.sessionEnded");
  }
  return {
    root: session.path,
    place: session.branch === null ? projectId : session.id,
  };
}
