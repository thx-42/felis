import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { type AgentFile, handleSchema } from "@felis/shared";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { parseAgentFile, serializeAgentFile } from "./agent-file.ts";

const workspaceIdSchema = z.uuid();

export function agentFilePath(
  dataDir: string,
  workspaceId: string,
  handle: string,
): string {
  if (!workspaceIdSchema.safeParse(workspaceId).success) {
    throw new AppError(
      "AGENT_PATH_INVALID",
      "agents:errors.agentStore.invalidWorkspaceId",
      { params: { workspaceId } },
    );
  }
  if (!handleSchema.safeParse(handle).success) {
    throw new AppError(
      "AGENT_PATH_INVALID",
      "agents:errors.agentStore.invalidHandle",
      {
        params: { handle },
      },
    );
  }
  return join(dataDir, "workspaces", workspaceId, "agents", `${handle}.md`);
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function readAgentFile(filePath: string): Promise<AgentFile> {
  let content: string;
  try {
    content = await readFile(filePath, "utf8");
  } catch (cause) {
    if (isNotFound(cause)) {
      throw new AppError(
        "AGENT_FILE_NOT_FOUND",
        "agents:errors.agentStore.fileNotFound",
        { cause, params: { filePath } },
      );
    }
    throw new AppError(
      "AGENT_FILE_IO",
      "agents:errors.agentStore.fileReadFailed",
      { cause, params: { filePath } },
    );
  }
  return parseAgentFile(content);
}

/** A list of agents shows the others when one file is missing or damaged. */
export async function readableAgentFile(
  filePath: string,
): Promise<AgentFile | undefined> {
  try {
    return await readAgentFile(filePath);
  } catch (error) {
    if (error instanceof AppError) return undefined;
    throw error;
  }
}

// Never hides the write error: a failed cleanup is attached to it.
async function discardTempFile(
  filePath: string,
  writeError: unknown,
): Promise<unknown> {
  try {
    await rm(filePath, { force: true });
    return writeError;
  } catch (cleanupError) {
    return new AggregateError([writeError, cleanupError]);
  }
}

export async function writeAgentFile(
  filePath: string,
  file: AgentFile,
): Promise<void> {
  const content = serializeAgentFile(file);
  const directory = dirname(filePath);
  const tempPath = join(
    directory,
    `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await mkdir(directory, { recursive: true });
    await writeFile(tempPath, content, "utf8");
    await rename(tempPath, filePath);
  } catch (error) {
    const cause = await discardTempFile(tempPath, error);
    throw new AppError(
      "AGENT_FILE_IO",
      "agents:errors.agentStore.fileWriteFailed",
      { cause, params: { filePath } },
    );
  }
}
