import { z } from "zod";

/** The hues a group can take, as Discord's roles (D-131). */
export const groupColors = [
  "blue",
  "pink",
  "green",
  "gold",
  "violet",
  "red",
  "teal",
  "grey",
] as const;

export const groupColorSchema = z.enum(groupColors);

export const groupNameSchema = z.string().trim().min(1).max(40);

/** A group of agents: a name, a colour, a chief who stands for it. */
export const orgGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: groupColorSchema,
  /** Null only while the group is empty. */
  chiefMemberId: z.string().nullable(),
  position: z.number().int(),
});

/** Where an agent stands in one workspace: whom it answers to, its group. */
export const orgPlaceSchema = z.object({
  memberId: z.string(),
  reportsTo: z.string().nullable(),
  groupId: z.string().nullable(),
});

export const orgSchema = z.object({
  groups: z.array(orgGroupSchema),
  /** Agents without a row have no place: nobody above, no group. */
  places: z.array(orgPlaceSchema),
});

/**
 * Puts an agent under a member, or into a group (it then answers to the
 * group's chief, or becomes the chief of an empty group), or nowhere.
 */
export const setPlaceSchema = z.strictObject({
  reportsTo: z.string().min(1).nullable(),
  groupId: z.string().min(1).nullable(),
});

export const createGroupSchema = z.strictObject({
  name: groupNameSchema,
  color: groupColorSchema,
});

/** A group always has a chief: the first of the agents it starts with. */
export const createTeamSchema = createGroupSchema.extend({
  memberIds: z.array(z.string().min(1)).min(1).max(100),
});

export const updateGroupSchema = z.strictObject({
  name: groupNameSchema.optional(),
  color: groupColorSchema.optional(),
  /** One of the group's members. */
  chiefMemberId: z.string().min(1).optional(),
  /** Moves the whole group: whom its chief answers to. */
  reportsTo: z.string().min(1).nullable().optional(),
});

export type GroupColor = z.infer<typeof groupColorSchema>;
export type OrgGroup = z.infer<typeof orgGroupSchema>;
export type OrgPlace = z.infer<typeof orgPlaceSchema>;
export type Org = z.infer<typeof orgSchema>;
export type SetPlace = z.infer<typeof setPlaceSchema>;
export type CreateGroup = z.infer<typeof createGroupSchema>;
export type CreateTeam = z.infer<typeof createTeamSchema>;
export type UpdateGroup = z.infer<typeof updateGroupSchema>;
