import { z } from "zod";
import { gatewaySecretsSchema } from "./gateway.ts";

/** The messaging apps an agent can set up from a chat card (D-357). */
export const gatewayCardNetworks = ["telegram", "discord", "slack"] as const;

/**
 * A messaging app an agent offers to answer from: nothing is connected until
 * a human types the tokens on the card, which go to the vault, never to it.
 */
export const gatewayCardSchema = z.object({
  kind: z.literal("gateway"),
  network: z.enum(gatewayCardNetworks),
  /** The connection's name, as the settings list shows it. */
  name: z.string().trim().min(1).max(40),
  reason: z.string().max(280).optional(),
  /** The connection it created, once a human accepted it. */
  applied: z.string().optional(),
});

export const applyGatewayCardSchema = z.strictObject({
  secrets: gatewaySecretsSchema,
});

export type GatewayCard = z.infer<typeof gatewayCardSchema>;
export type ApplyGatewayCard = z.infer<typeof applyGatewayCardSchema>;
