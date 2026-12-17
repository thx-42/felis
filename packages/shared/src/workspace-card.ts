import { z } from "zod";

/** A workspace an agent proposes; nothing exists until a human accepts it (D-283). */
export const workspaceCardSchema = z.object({
  kind: z.literal("workspace"),
  /** The name the agent suggests; the human may change it. */
  name: z.string().trim().min(1).max(64),
  reason: z.string().max(280).optional(),
  /** Set once the human chose. */
  outcome: z
    .discriminatedUnion("kind", [
      z.object({
        kind: z.literal("created"),
        workspaceId: z.string(),
        /** The name the human kept or typed; absent on cards answered before. */
        name: z.string().trim().min(1).max(64).optional(),
      }),
      z.object({ kind: z.literal("declined") }),
    ])
    .optional(),
});

export type WorkspaceCard = z.infer<typeof workspaceCardSchema>;
