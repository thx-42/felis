import { z } from "zod";

/**
 * An agent asks for its computer to reach the local network, cut by default
 * (D-396): nothing changes until a human allows it.
 */
export const localNetworkCardSchema = z.object({
  kind: z.literal("local_network"),
  reason: z.string().max(280).optional(),
  /** The computer a human opened, once they accepted. */
  applied: z.string().optional(),
});

export const applyLocalNetworkCardSchema = z.strictObject({
  computerId: z.string().min(1).max(64),
});

export type LocalNetworkCard = z.infer<typeof localNetworkCardSchema>;
export type ApplyLocalNetworkCard = z.infer<typeof applyLocalNetworkCardSchema>;
