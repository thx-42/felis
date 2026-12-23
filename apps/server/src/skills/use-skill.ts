import {
  defaultLocale,
  type Locale,
  type Skill,
  type SkillSummary,
} from "@felis/shared";
import type { Logger } from "pino";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import {
  builtinSkills,
  isBuiltinSkill,
  readBuiltinSkill,
} from "./builtin-skills.ts";
import { recordUse } from "./skill-history.ts";
import { listSkills, readSkill } from "./skill-store.ts";

export function useSkillInputFor(locale: Locale) {
  return z.object({
    name: z
      .string()
      .min(1)
      .max(64)
      .describe(translate(locale, "skills:model.nameDescription")),
  });
}

export const useSkillInput = useSkillInputFor(defaultLocale);

type Where = {
  dataDir?: string | undefined;
  workspaceId: string;
  db: Database;
  /** The conversation that loaded the skill, when there is one. */
  threadId?: string | null | undefined;
  logger?: Pick<Logger, "warn"> | undefined;
};

function whereLocale(where: Where): Locale {
  return workspaceLocale(where.db, where.workspaceId);
}

/** The built-in skills, then the workspace's ones (none when the server keeps no files). */
export async function workspaceSkills(where: Where): Promise<SkillSummary[]> {
  const locale = whereLocale(where);
  const builtin = await builtinSkills(locale);
  if (where.dataDir === undefined) return builtin;
  const workspace = await listSkills(
    where.dataDir,
    where.workspaceId,
    where.logger,
  );
  // A workspace with its own skills/felis/ folder must not shadow the builtin.
  const own = workspace.filter((skill) => !isBuiltinSkill(skill.name));
  return [...builtin, ...own];
}

/** What the agent reads in its instructions: names and descriptions only. */
export function skillCatalog(skills: SkillSummary[], locale: Locale): string {
  if (skills.length === 0) return "";
  return [
    translate(locale, "skills:model.catalogIntro"),
    ...skills.map((skill) =>
      translate(locale, "skills:model.catalogItem", {
        name: skill.name,
        description: skill.description,
      }),
    ),
  ].join("\n");
}

function mayRead(where: { agentMemberId: string }): boolean {
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action: "skill.read",
  });
  return verdict === "allow";
}

export const listSkillsInput = z.object({});

/** A tool result, and whether the lookup failed. */
type Answer = { text: string; failed: boolean };

const found = (text: string): Answer => ({ text, failed: false });
const refused = (text: string): Answer => ({ text, failed: true });

/** The workspace's skills, as the tool result the agent reads. */
export async function listSkillsTool(
  where: Where & { agentMemberId: string },
): Promise<Answer> {
  const locale = whereLocale(where);
  if (!mayRead(where)) {
    return refused(translate(locale, "skills:model.unavailable"));
  }
  try {
    const skills = await workspaceSkills(where);
    if (skills.length === 0) {
      return found(translate(locale, "skills:model.empty"));
    }
    const lines = skills
      .map((skill) =>
        translate(locale, "skills:model.catalogItem", {
          name: skill.name,
          description: skill.description,
        }),
      )
      .join("\n");
    return found(lines);
  } catch (error) {
    if (error instanceof AppError) return refused(error.message);
    throw error;
  }
}

function usedSkill(
  where: Where & { agentMemberId: string },
  locale: Locale,
  skill: Skill,
): Answer {
  recordUse(where.db, {
    workspaceId: where.workspaceId,
    name: skill.name,
    agentMemberId: where.agentMemberId,
    threadId: where.threadId ?? null,
  });
  const body = { name: skill.name, body: skill.body };
  return found(translate(locale, "skills:model.body", body));
}

/** The body of a skill, as the tool result the agent reads (D-049). */
export async function useSkill(
  where: Where & { agentMemberId: string },
  input: unknown,
): Promise<Answer> {
  const locale = whereLocale(where);
  const parsed = useSkillInput.safeParse(input);
  if (!parsed.success) {
    return refused(translate(locale, "skills:model.malformedCall"));
  }
  if (!mayRead(where)) {
    return refused(translate(locale, "skills:model.unavailable"));
  }
  const name = parsed.data.name;
  try {
    if (isBuiltinSkill(name)) {
      const skill = await readBuiltinSkill(name, locale);
      if (skill === null) {
        return refused(translate(locale, "skills:model.unavailable"));
      }
      return usedSkill(where, locale, skill);
    }
    if (where.dataDir === undefined) {
      return refused(translate(locale, "skills:model.unavailable"));
    }
    const skill = await readSkill(where.dataDir, where.workspaceId, name);
    return usedSkill(where, locale, skill);
  } catch (error) {
    if (error instanceof AppError) return refused(error.message);
    throw error;
  }
}
