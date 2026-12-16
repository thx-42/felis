import { readFile } from "node:fs/promises";
import type { Locale, Skill, SkillSummary } from "@felis/shared";
import { parseSkillFile } from "./skill-file.ts";

export const builtinSkillNames: readonly ["felis"] = ["felis"];

const cache = new Map<string, Skill>();

export function isBuiltinSkill(name: string): boolean {
  return (builtinSkillNames as readonly string[]).includes(name);
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readMarkdown(name: string, locale: Locale): Promise<string> {
  const path = new URL(`./builtin/${name}/${locale}.md`, import.meta.url);
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (locale === "fr" || !isNotFound(error)) throw error;
    return readMarkdown(name, "fr");
  }
}

/** Summaries of the built-in skills, in the locale (falls back to "fr" when the locale file is missing). */
export async function builtinSkills(locale: Locale): Promise<SkillSummary[]> {
  const summaries: SkillSummary[] = [];
  for (const name of builtinSkillNames) {
    const skill = await readBuiltinSkill(name, locale);
    if (skill !== null) {
      summaries.push({ name: skill.name, description: skill.description });
    }
  }
  return summaries;
}

/** The built-in skill, or null when the name is not built-in. */
export async function readBuiltinSkill(
  name: string,
  locale: Locale,
): Promise<Skill | null> {
  if (!isBuiltinSkill(name)) return null;
  const key = `${name}:${locale}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const skill = parseSkillFile(await readMarkdown(name, locale));
  cache.set(key, skill);
  return skill;
}
