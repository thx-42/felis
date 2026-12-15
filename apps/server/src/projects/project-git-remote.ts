import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { project } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { GIT, type Link, runGit, runGitOrFail } from "./project-git-exec.ts";
import { toProject } from "./project-store.ts";

/** The network can be slow; the credential may wait for a click (D-154). */
const REMOTE_TIMEOUT_MS = 120_000;

/** Git never prompts in the container: a missing credential fails at once. */
const noPrompt = "export GIT_TERMINAL_PROMPT=0";

export type GitRemoteAction = "fetch" | "pull" | "push";

/** Where a Git remote points: the host and path an ask must match. */
export type GitRemoteTarget = { host: string; path: string | null };

function normalizeRemotePath(raw: string): string | null {
  const cleaned = raw.replace(/^\/+/, "");
  return cleaned === "" ? null : cleaned;
}

/** Reads the host and path of an https, ssh or scp-like Git remote URL. */
export function remoteTargetOf(remoteUrl: string): GitRemoteTarget | null {
  const trimmed = remoteUrl.trim();
  if (trimmed === "") return null;
  let host: string;
  let path: string;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "file:" || url.hostname === "") return null;
    host = url.hostname;
    path = url.pathname;
  } catch {
    const match = /^(?:[^@/\s]+@)?([^:/\s]+):(.+)$/.exec(trimmed);
    if (!match) return null;
    host = match[1] ?? "";
    path = match[2] ?? "";
  }
  if (host === "") return null;
  return {
    host: host.toLowerCase(),
    path: normalizeRemotePath(path),
  };
}

/** The project's actual Git remote, falling back to its clone URL when Git has none. */
export async function gitRemoteTarget(
  db: Database,
  link: Link,
  projectId: string,
): Promise<GitRemoteTarget | null> {
  const configured = await runGit(
    link,
    projectId,
    `${GIT} remote get-url origin`,
  );
  if (configured.exitCode === 0) {
    const target = remoteTargetOf(configured.stdout);
    if (target !== null) return target;
  }
  const row = db.select().from(project).where(eq(project.id, projectId)).get();
  if (!row) return null;
  const source = toProject(row).source;
  return source.kind === "clone" ? remoteTargetOf(source.url) : null;
}

const commands: Record<GitRemoteAction, string> = {
  fetch: `${GIT} fetch --prune`,
  pull: `${GIT} pull --ff-only`,
  // Without an upstream, the branch is pushed to origin under its own name.
  push: `if ${GIT} rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then ${GIT} push; else ${GIT} push -u origin HEAD; fi`,
};

/** Fetches, pulls or pushes; a repository without a remote is a known error. */
export async function gitRemote(
  link: Link,
  projectId: string,
  action: GitRemoteAction,
): Promise<void> {
  const remotes = await runGitOrFail(link, projectId, `${GIT} remote`);
  if (remotes.stdout.trim() === "") {
    throw new AppError("GIT_FAILED", "projects:errors.gitNoRemote");
  }
  await runGitOrFail(
    link,
    projectId,
    `${noPrompt}\n${commands[action]}`,
    REMOTE_TIMEOUT_MS,
  );
}
