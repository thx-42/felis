import type { Project } from "@felis/shared";
import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";
import { AppError } from "../errors.ts";
import { noteSetup } from "./project-setup.ts";
import { starterScript } from "./project-starter.ts";

type Link = Pick<SpawnerLink, "request">;

/** A full clone is bounded; the history stays shallow (D-139). */
const CLONE_DEPTH = 50;
const CLONE_TIMEOUT_MS = 600_000;
const CHECK_TIMEOUT_MS = 10_000;
const DETAIL_LENGTH = 500;

function badUrl(): AppError {
  return new AppError("PROJECT_BAD_URL", "projects:errors.badUrl");
}

/** Only https URLs are cloned, so nothing like `file://` or `git+ssh` sneaks in. */
function httpsUrlOf(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw badUrl();
  }
  if (url.protocol !== "https:") throw badUrl();
  // A token in the URL would reach the command and its errors: refused (rule 3).
  if (url.username !== "" || url.password !== "") throw badUrl();
  return url.toString();
}

/** Single-quotes a value for the shell; a quote inside closes, escapes and reopens. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** An empty project is a repository from its first start: the Git view and the agents' git tools need one. */
async function initIfNeeded(
  link: Link,
  project: Project,
  logger: Logger | undefined,
): Promise<void> {
  // Best effort: the project stays usable without it, and its terminal can
  // still run git init; a failure is logged, never thrown at the start.
  try {
    const init = await link.request({
      type: "project.exec",
      projectId: project.id,
      command: "test -d .git || git init -q -b main",
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    if (init.exitCode === 0) return;
    logger?.warn(
      { projectId: project.id, detail: init.stderr.slice(-DETAIL_LENGTH) },
      "git init failed in an empty project",
    );
  } catch (error) {
    logger?.warn(
      { err: error, projectId: project.id },
      "git init failed in an empty project",
    );
  }
}

/** A blank project that chose a language gets its starter once; a failure is logged and shown on the page, never thrown. */
async function starterIfNeeded(
  link: Link,
  project: Project,
  logger: Logger | undefined,
): Promise<void> {
  const { source } = project;
  if (source.kind !== "empty" || source.starter === undefined) return;
  let detail: string;
  try {
    const done = await link.request({
      type: "project.exec",
      projectId: project.id,
      command: starterScript(source.starter),
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    if (done.exitCode === 0) return;
    detail = done.stderr.slice(-DETAIL_LENGTH);
    logger?.warn(
      { projectId: project.id, detail },
      "The starter could not be written",
    );
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error);
    logger?.warn({ err: error, projectId: project.id }, "The starter failed");
  }
  await noteSetup(link, project.id, "failed", detail, logger);
}

/** The repository in /workspace, once: a public clone at the first start (D-139: private access comes with the Git helper). */
export async function cloneIfNeeded(
  link: Link,
  project: Project,
  logger?: Logger,
): Promise<void> {
  const source = project.source;
  if (source.kind === "empty") {
    await initIfNeeded(link, project, logger);
    return starterIfNeeded(link, project, logger);
  }
  if (source.credential !== undefined) {
    throw new AppError("PROJECT_PRIVATE_CLONE", "projects:errors.privateClone");
  }
  const url = httpsUrlOf(source.url);
  const existing = await link.request({
    type: "project.exec",
    projectId: project.id,
    command: "test -d .git",
    timeoutMs: CHECK_TIMEOUT_MS,
  });
  if (existing.exitCode === 0) return;
  const cloned = await link.request({
    type: "project.exec",
    projectId: project.id,
    command: `git clone --depth ${CLONE_DEPTH} -- ${shellQuote(url)} .`,
    timeoutMs: CLONE_TIMEOUT_MS,
  });
  if (cloned.exitCode !== 0) {
    throw new AppError("PROJECT_CLONE_FAILED", "projects:errors.cloneFailed", {
      params: { detail: cloned.stderr.slice(-DETAIL_LENGTH) },
    });
  }
}
