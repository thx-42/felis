import { z } from "zod";
import { forThemSchema, rolePresetSchema } from "./for-them.ts";
import { groupColorSchema, groupNameSchema } from "./org.ts";

/** What a role lets its members do in the whole workspace (D-244). */
export const roleRights = ["workspace", "agents", "roles", "rooms"] as const;
export type RoleRight = (typeof roleRights)[number];

export const roleRightsSchema = z.strictObject({
  /** Its name, photo, providers, computers, tools. */
  workspace: z.boolean(),
  /** Create, change and delete the agents below. Never on a team. */
  agents: z.boolean(),
  /** Create, change and give the roles below. */
  roles: z.boolean(),
  /** See and manage every room. */
  rooms: z.boolean(),
});

/** What a team's chief does to its agents: alone, with a human's yes, never. */
export const chiefPowers = ["alone", "ask", "no"] as const;
export const chiefPowerSchema = z.enum(chiefPowers);
export const chiefMaySchema = z.strictObject({
  create: chiefPowerSchema,
  update: chiefPowerSchema,
  delete: chiefPowerSchema,
});

/** A role, held by humans and agents alike; a team is a role with a chief. */
export const roleSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: groupColorSchema,
  team: z.boolean(),
  /** Only on a team: nobody changes its agents, nor the team itself. */
  locked: z.boolean(),
  chiefMemberId: z.string().nullable(),
  rights: roleRightsSchema,
  chiefMay: chiefMaySchema,
  /** What the agents may do when one of its members asks (D-297). */
  forThem: forThemSchema,
  memberIds: z.array(z.string()),
});

export const roleMemberSchema = z.object({
  id: z.string(),
  owner: z.boolean(),
  agent: z.boolean(),
});

/** Every role, the highest first, and everyone who may hold one. */
export const roleBookSchema = z.object({
  roles: z.array(roleSchema),
  members: z.array(roleMemberSchema),
});

export const createRoleSchema = z.strictObject({
  name: groupNameSchema,
  color: groupColorSchema,
  memberIds: z.array(z.string().min(1)).max(200).default([]),
  /** What the agents may do for its members; left out, a family member's. */
  preset: rolePresetSchema.optional(),
});

export const updateRoleSchema = z.strictObject({
  name: groupNameSchema.optional(),
  color: groupColorSchema.optional(),
  rights: roleRightsSchema.partial().optional(),
  team: z.boolean().optional(),
  locked: z.boolean().optional(),
  /** One of the team's agents. */
  chiefMemberId: z.string().min(1).optional(),
  chiefMay: chiefMaySchema.partial().optional(),
  forThem: forThemSchema.partial().optional(),
});

/** Just above another role, or last. */
export const moveRoleSchema = z.strictObject({
  beforeId: z.string().min(1).nullable(),
});

export type RoleRights = z.infer<typeof roleRightsSchema>;
export type ChiefPower = z.infer<typeof chiefPowerSchema>;
export type ChiefMay = z.infer<typeof chiefMaySchema>;
export type Role = z.infer<typeof roleSchema>;
export type RoleMember = z.infer<typeof roleMemberSchema>;
export type RoleBook = z.infer<typeof roleBookSchema>;
export type CreateRole = z.infer<typeof createRoleSchema>;
export type UpdateRole = z.infer<typeof updateRoleSchema>;
export type MoveRole = z.infer<typeof moveRoleSchema>;
