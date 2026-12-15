import type { Locale } from "@felis/shared";
import { z } from "zod";
import { memberOf } from "../board/board-tool-people.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { planningIn } from "../runs/plan.ts";
import { mayGiveRole } from "./agent-powers.ts";
import { readRoleBook } from "./role-book.ts";
import { giveRole, takeRole } from "./role-store.ts";

export const roleToolName = "set_member_role";

function inputFor(locale: Locale) {
  return z.object({
    who: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .describe(translate(locale, "runs:tools.roleWho")),
    role: z.string().trim().min(1).max(40),
    held: z.boolean().describe(translate(locale, "runs:tools.roleHeld")),
  });
}

const specs = perLocale((locale: Locale) => ({
  [roleToolName]: {
    description: translate(locale, "runs:tools.roleSet"),
    inputSchema: inputFor(locale),
  },
}));

/** Offered only to an agent one of whose roles manages roles (D-244). */
export const roleToolSpecs = (locale: Locale) => specs[locale];

/** Gives a role below the agent's own to someone below it, or takes it back. */
export function roleTool(
  where: {
    db: Database;
    workspaceId: string;
    agentMemberId: string;
    threadId?: string | undefined;
  },
  raw: unknown,
): { text: string; failed: boolean } {
  const { db, workspaceId, agentMemberId } = where;
  const locale = workspaceLocale(db, workspaceId);
  const parsed = inputFor(locale).safeParse(raw);
  if (!parsed.success) {
    const issues = z.prettifyError(parsed.error);
    return {
      text: translate(locale, "runs:model.rooms.invalid", { issues }),
      failed: true,
    };
  }
  const { who, role, held } = parsed.data;
  try {
    const target = memberOf({ ...where, locale }, who).id;
    const found = readRoleBook(db, workspaceId).roles.find(
      (one) => one.name.toLowerCase() === role.toLowerCase(),
    );
    if (!found) throw new AppError("NOT_FOUND", "api:errors.roleUnknown");
    const verdict = authorize({
      actorMemberId: agentMemberId,
      targetMemberId: target,
      action: "role.give",
      mayGiveRole: mayGiveRole(db, workspaceId, {
        actor: agentMemberId,
        target,
        roleId: found.id,
      }),
      planning: planningIn(db, where.threadId),
    });
    if (verdict !== "allow") {
      throw new AppError("FORBIDDEN", "api:errors.roleNotGiven");
    }
    const change = held ? giveRole : takeRole;
    change({ db, workspaceId, memberId: agentMemberId }, target, found.id);
    return {
      text: translate(
        locale,
        held ? "runs:model.roleGiven" : "runs:model.roleTaken",
        { who, role: found.name },
      ),
      failed: false,
    };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
