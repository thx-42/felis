import { z } from "zod";
import { gatewayNetworks } from "./gateway.ts";

/** A person added without a felis account: a name, and a role if chosen (D-296). */
export const addPersonSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  roleId: z.string().max(64).nullable(),
});
export type AddPerson = z.infer<typeof addPersonSchema>;

/** Connecting a card to the agents: the role, when the person becomes a member. */
export const connectCardSchema = z.strictObject({
  roleId: z.string().max(64).nullable(),
});
export type ConnectCard = z.infer<typeof connectCardSchema>;

/** Where the person can write to reach the workspace's agents. */
export const personReachSchema = z.object({
  network: z.enum(gatewayNetworks),
  name: z.string(),
  accountLabel: z.string(),
});

/** The code a person sends from a messaging app, and where to send it. */
export const personCodeSchema = z.object({
  memberId: z.string(),
  code: z.string(),
  expiresAt: z.string(),
  reach: z.array(personReachSchema),
});
export type PersonCode = z.infer<typeof personCodeSchema>;

/** The six digits the agent gave on the messaging app. */
export const memberClaimSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

/** Who a claim code is about, shown before « C’est moi ». */
export const memberClaimPreviewSchema = z.object({
  name: z.string(),
  workspaceName: z.string(),
  roles: z.array(z.string()),
  networks: z.array(z.enum(gatewayNetworks)),
});
export type MemberClaimPreview = z.infer<typeof memberClaimPreviewSchema>;

export const memberClaimedSchema = z.object({ workspaceId: z.string() });
