import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  type InstructionVersion,
  instructionVersionsSchema,
} from "@felis/shared";
import { AppError } from "../errors.ts";

/** Past this many, the oldest instructions go. */
const kept = 30;

/** Beside the agent's file, hidden: `minou.md` keeps `.minou.versions.json`. */
const versionsPath = (filePath: string) =>
  join(dirname(filePath), `.${basename(filePath, ".md")}.versions.json`);

/** The instructions an agent had before, the latest first. */
export async function instructionVersions(
  filePath: string,
): Promise<InstructionVersion[]> {
  try {
    const content = await readFile(versionsPath(filePath), "utf8");
    return instructionVersionsSchema.parse(JSON.parse(content)).versions;
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") {
      return [];
    }
    throw new AppError(
      "AGENT_FILE_IO",
      "agents:errors.agentStore.fileReadFailed",
      { cause, params: { filePath: versionsPath(filePath) } },
    );
  }
}

/** Puts aside what the agent was told until now. Call it while its file is held. */
export async function keepInstructions(
  filePath: string,
  body: string,
): Promise<void> {
  const versions = [
    { replacedAt: new Date().toISOString(), body },
    ...(await instructionVersions(filePath)),
  ].slice(0, kept);
  const path = versionsPath(filePath);
  await mkdir(dirname(path), { recursive: true });
  // Aside, then renamed: cut short, it would refuse every later change.
  const draft = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(draft, JSON.stringify({ versions }), "utf8");
    await rename(draft, path);
  } finally {
    await rm(draft, { force: true });
  }
}

export const forgetInstructions = (filePath: string): Promise<void> =>
  rm(versionsPath(filePath), { force: true });
