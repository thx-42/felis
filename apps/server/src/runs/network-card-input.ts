import type { Locale } from "@felis/shared";
import { z } from "zod";
import { perLocale, translate } from "../i18n/i18n.ts";

export const proposeNetworkToolName = "propose_local_network";

/** The `propose_local_network` input, in the model's language (D-396). */
export function buildProposeNetworkInput(locale: Locale) {
  return z.object({
    reason: z
      .string()
      .max(280)
      .optional()
      .describe(translate(locale, "runs:tools.localNetworkReason")),
  });
}

/** Offered only with a computer: it is the one to open. */
export const proposeNetworkSpecs = perLocale((locale) => ({
  [proposeNetworkToolName]: {
    description: translate(locale, "runs:tools.proposeLocalNetwork"),
    inputSchema: buildProposeNetworkInput(locale),
  },
}));
