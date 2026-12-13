import type { Locale } from "@felis/shared";
import { goalNote, isGoalRequest } from "../goals/goal-request.ts";
import { isPlanRequest, planNote } from "./plan.ts";

/** What a message's command adds under it: `/plan` (D-050), `/goal` (D-232). */
export function requestNote(
  bodyMd: string,
  locale: Locale,
): string | undefined {
  if (isPlanRequest(bodyMd)) return planNote(locale);
  return isGoalRequest(bodyMd) ? goalNote(locale) : undefined;
}
