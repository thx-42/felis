import type { TFunction } from "i18next";
import { ApiError } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";

/** A failed people request, with the 403 translated into plain words. */
export function peopleErrorText(
  error: unknown,
  t: TFunction<"people">,
): string {
  if (error instanceof ApiError && error.status === 403) {
    return t("errors.forbidden");
  }
  return errorText(error);
}

/** The same, as the Error a form dialog expects. */
export function peopleError(error: unknown, t: TFunction<"people">): Error {
  return new Error(peopleErrorText(error, t));
}
