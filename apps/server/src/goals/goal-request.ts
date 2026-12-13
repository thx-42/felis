import type { Locale } from "@felis/shared";
import { translate } from "../i18n/i18n.ts";

/** A human message asking for a goal: `/goal` and what they want (D-232). */
export function isGoalRequest(bodyMd: string): boolean {
  return /^\/goal(\s|$)/.test(bodyMd.trimStart());
}

/** What the agent reads under it, whatever its engine. */
export const goalNote = (locale: Locale) =>
  translate(locale, "goals:model.requestNote");
