import { handleOfMember } from "../board/board-tool-people.ts";
import { type TextKey, type TextParams, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import type { ExecuteDeps, Job } from "../runs/execute.ts";

/** Where a goal tool is called from: the agent's run. */
export type GoalWhere = ExecuteDeps & Job;
export type GoalAnswer = { text: string; failed: boolean };

export const localeOf = (where: GoalWhere) =>
  workspaceLocale(where.db, where.workspaceId);

/** What the agent reads after its call. */
export const say = (
  where: GoalWhere,
  key: TextKey,
  params: TextParams = {},
  failed = false,
): GoalAnswer => ({ text: translate(localeOf(where), key, params), failed });

export const at = (where: GoalWhere, memberId: string) =>
  `@${handleOfMember(where.db, memberId)}`;
