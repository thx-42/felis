import { defaultLocale, type Locale, skillNameSchema } from "@felis/shared";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { recordRevision } from "./skill-history.ts";
import { skillExists, writeSkill as storeSkill } from "./skill-store.ts";

export function writeSkillInputFor(locale: Locale) {
  return z.object({
    name: skillNameSchema.describe(
      translate(locale, "skills:model.nameDescription"),
    ),
    description: z
      .string()
      .trim()
      .min(1)
      .max(1024)
      .describe(translate(locale, "skills:model.writeDescription")),
    body: z
      .string()
      .max(50000)
      .describe(translate(locale, "skills:model.writeBody")),
  });
}

export const writeSkillInput = writeSkillInputFor(defaultLocale);

type Where = {
  db: Database;
  dataDir?: string | undefined;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
};

/** A tool result, and whether the call failed. */
type Answer = { text: string; failed: boolean };

const found = (text: string): Answer => ({ text, failed: false });
const refused = (text: string): Answer => ({ text, failed: true });

function mayWrite(where: Where): boolean {
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action: "skill.write",
    planning: planningIn(where.db, where.threadId),
  });
  return verdict === "allow";
}

/** An agent writes or improves a skill, and the revision says so. */
export async function writeSkillTool(
  where: Where,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const parsed = writeSkillInput.safeParse(input);
  if (!parsed.success) {
    return refused(translate(locale, "skills:model.malformedWrite"));
  }
  if (!mayWrite(where)) {
    return refused(translate(locale, "runs:model.refusedByRule"));
  }
  if (where.dataDir === undefined) {
    return refused(translate(locale, "skills:model.unavailable"));
  }
  try {
    const { name, description, body } = parsed.data;
    const existed = await skillExists(where.dataDir, where.workspaceId, name);
    await storeSkill(where.dataDir, where.workspaceId, {
      name,
      description,
      body,
    });
    recordRevision(where.db, {
      workspaceId: where.workspaceId,
      name,
      action: existed ? "update" : "create",
      authorMemberId: where.agentMemberId,
      description,
      body,
    });
    return found(translate(locale, "skills:model.written", { name }));
  } catch (error) {
    if (error instanceof AppError) return refused(error.messageIn(locale));
    throw error;
  }
}
