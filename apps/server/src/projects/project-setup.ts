import { type ProjectSetup, projectSetupSchema } from "@felis/shared";
import type { Logger } from "pino";
import type { SpawnerLink } from "../computers/link.ts";

type Link = Pick<SpawnerLink, "request">;

const TIMEOUT_MS = 10_000;

/** One file per project: machines in folder mode share a home (D-223). */
export function setupKey(projectId: string): string {
  return projectId.replaceAll(/[^\w-]/g, "_");
}

function fileOf(projectId: string): string {
  return `"$HOME/.local/share/felis/setup-${setupKey(projectId)}.status"`;
}

function logOf(projectId: string): string {
  return `"$HOME/.local/share/felis/toolchain-${setupKey(projectId)}.log"`;
}

const LOG_MARK = "\n--felis-log--\n";
const LOG_BYTES = 4000;

/** Writes where the setup stands, for the page to read (D-223). */
export async function recordSetup(
  link: Link,
  projectId: string,
  state: "preparing" | "failed",
  detail = "",
): Promise<void> {
  const text = detail === "" ? state : `${state}\n${detail.slice(-1500)}`;
  const quoted = `'${text.replaceAll("'", "'\\''")}'`;
  const file = fileOf(projectId);
  await link.request({
    type: "project.exec",
    projectId,
    command: `mkdir -p "$(dirname ${file})" && printf %s ${quoted} > ${file}`,
    timeoutMs: TIMEOUT_MS,
  });
}

/** `recordSetup` for a project already on: a status that cannot be written is logged, never fatal. */
export async function noteSetup(
  link: Link,
  projectId: string,
  state: "preparing" | "failed",
  detail: string,
  logger?: Logger,
): Promise<void> {
  try {
    await recordSetup(link, projectId, state, detail);
  } catch (error) {
    logger?.warn({ err: error, projectId }, "Setup state not written");
  }
}

/** Where the setup stands: its file, first word the state, the rest what went wrong. */
export async function readSetup(
  link: Link,
  projectId: string,
): Promise<ProjectSetup> {
  const read = await link.request({
    type: "project.exec",
    projectId,
    command: `cat ${fileOf(projectId)} 2>/dev/null; printf '${LOG_MARK}'; tail -c ${LOG_BYTES} ${logOf(projectId)} 2>/dev/null; true`,
    timeoutMs: TIMEOUT_MS,
  });
  const [status = "", ...logParts] = read.stdout.split(LOG_MARK);
  const [first = "", ...rest] = status.trim().split("\n");
  const parsed = projectSetupSchema.safeParse({
    state: first === "" ? "none" : first.trim(),
    detail: rest.join("\n"),
    log: logParts.join(LOG_MARK).trim(),
  });
  return parsed.success ? parsed.data : { state: "none", detail: "", log: "" };
}
