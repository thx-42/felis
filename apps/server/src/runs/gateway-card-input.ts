import { gatewayCardNetworks, type Locale } from "@felis/shared";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";

/** The `propose_gateway` input, described in the model's language (D-288). */
export function buildProposeGatewayInput(locale: Locale) {
  const text = (key: "network" | "name" | "reason") =>
    translate(locale, `runs:tools.gateway.${key}`);
  return z.object({
    network: z.enum(gatewayCardNetworks).describe(text("network")),
    name: z.string().trim().min(1).max(40).describe(text("name")),
    reason: z.string().max(280).optional().describe(text("reason")),
  });
}
