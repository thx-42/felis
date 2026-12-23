import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { type Skill, type SkillSummary, skillNameSchema } from "@felis/shared";
import type { Logger } from "pino";
import { z } from "zod";
import { AppError } from "../errors.ts";
import { isBuiltinSkill } from "./builtin-skills.ts";
import { parseSkillFile, serializeSkillFile } from "./skill-file.ts";

const workspaceIdSchema = z.uuid();

function skillsDirectory(dataDir: string, workspaceId: string): string {
  if (!workspaceIdSchema.safeParse(workspaceId).success) {
    throw new AppError(
      "SKILL_PATH_INVALID",
      "skills:errors.invalidWorkspaceId",
      { params: { workspaceId } },
    );
  }
  return join(dataDir, "workspaces", workspaceId, "skills");
}

function checkName(name: string): void {
  if (!skillNameSchema.safeParse(name).success) {
    throw new AppError("SKILL_PATH_INVALID", "api:errors.invalidSkillName", {
      params: { name },
    });
  }
}

export function skillFilePath(
  dataDir: string,
  workspaceId: string,
  name: string,
): string {
  const directory = skillsDirectory(dataDir, workspaceId);
  checkName(name);
  return join(directory, name, "SKILL.md");
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Whether the skill's file is already there, without parsing it. */
export async function skillExists(
  dataDir: string,
  workspaceId: string,
  name: string,
): Promise<boolean> {
  try {
    await stat(skillFilePath(dataDir, workspaceId, name));
    return true;
  } catch (cause) {
    if (isNotFound(cause)) return false;
    throw new AppError("SKILL_FILE_IO", "skills:errors.readFailed", {
      cause,
      params: { filePath: skillFilePath(dataDir, workspaceId, name) },
    });
  }
}

async function readFileContent(
  filePath: string,
  name: string,
): Promise<string> {
  try {
    return await readFile(filePath, "utf8");
  } catch (cause) {
    if (isNotFound(cause)) {
      throw new AppError("SKILL_NOT_FOUND", "skills:errors.notFound", {
        cause,
        params: { name },
      });
    }
    throw new AppError("SKILL_FILE_IO", "skills:errors.readFailed", {
      cause,
      params: { filePath },
    });
  }
}

function parseNamed(content: string, filePath: string, name: string): Skill {
  let skill: Skill;
  try {
    skill = parseSkillFile(content);
  } catch (cause) {
    if (cause instanceof AppError && cause.code === "SKILL_FILE_INVALID") {
      throw new AppError(
        "SKILL_FILE_INVALID",
        "skills:errors.invalidStoredFile",
        { cause, params: { filePath, detail: cause.message } },
      );
    }
    throw cause;
  }
  if (skill.name !== name) {
    throw new AppError("SKILL_FILE_INVALID", "skills:errors.nameMismatch", {
      params: { filePath, skillName: skill.name, name },
    });
  }
  return skill;
}

async function loadSkill(filePath: string, name: string): Promise<Skill> {
  return parseNamed(await readFileContent(filePath, name), filePath, name);
}

async function listDirectories(directory: string): Promise<Dirent[]> {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch (cause) {
    if (isNotFound(cause)) return [];
    throw new AppError("SKILL_FILE_IO", "skills:errors.listFailed", {
      cause,
      params: { directory },
    });
  }
}

const unlisted = ["SKILL_NOT_FOUND", "SKILL_FILE_INVALID"];

/** The skills that can be read: a damaged file never hides the others. */
export async function listSkills(
  dataDir: string,
  workspaceId: string,
  logger?: Pick<Logger, "warn">,
): Promise<SkillSummary[]> {
  const directory = skillsDirectory(dataDir, workspaceId);
  const entries = await listDirectories(directory);
  const names = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const skills: SkillSummary[] = [];
  for (const name of names) {
    try {
      const skill = await loadSkill(join(directory, name, "SKILL.md"), name);
      skills.push({ name: skill.name, description: skill.description });
    } catch (cause) {
      if (!(cause instanceof AppError) || !unlisted.includes(cause.code))
        throw cause;
      if (cause.code === "SKILL_FILE_INVALID")
        logger?.warn({ err: cause, workspaceId, name }, "skill file skipped");
    }
  }
  return skills;
}

export async function readSkill(
  dataDir: string,
  workspaceId: string,
  name: string,
): Promise<Skill> {
  return loadSkill(skillFilePath(dataDir, workspaceId, name), name);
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

export async function writeSkill(
  dataDir: string,
  workspaceId: string,
  skill: Skill,
): Promise<void> {
  if (isBuiltinSkill(skill.name)) {
    throw new AppError("SKILL_NAME_RESERVED", "skills:errors.reservedName", {
      params: { name: skill.name },
    });
  }
  const filePath = skillFilePath(dataDir, workspaceId, skill.name);
  const content = serializeSkillFile(skill);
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
    throw new AppError("SKILL_FILE_IO", "skills:errors.writeFailed", {
      cause,
      params: { filePath },
    });
  }
}

export async function deleteSkill(
  dataDir: string,
  workspaceId: string,
  name: string,
): Promise<void> {
  const directory = dirname(skillFilePath(dataDir, workspaceId, name));
  try {
    await rm(directory, { recursive: true });
  } catch (cause) {
    if (isNotFound(cause)) {
      throw new AppError("SKILL_NOT_FOUND", "skills:errors.notFound", {
        cause,
        params: { name },
      });
    }
    throw new AppError("SKILL_FILE_IO", "skills:errors.deleteFailed", {
      cause,
      params: { name },
    });
  }
}
