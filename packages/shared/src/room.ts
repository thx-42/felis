import { z } from "zod";
import { lineSchema } from "./text.ts";

/** A room's or a category's own name; its identifier is a UUID, never the name. */
export const roomNameSchema = lineSchema(1, 64);

export const createRoomSchema = z.strictObject({
  name: roomNameSchema,
  categoryId: z.string().nullable(),
  /** The agent that answers when a message names nobody; none, when null. */
  principalAgentMemberId: z.string().nullable(),
  /** Who is in the room; everyone, later arrivals included, when null. */
  memberIds: z.array(z.string()).max(200).nullable().optional(),
});

export const createdRoomSchema = z.object({
  id: z.string(),
  threadId: z.string(),
});

export const renameSchema = z.strictObject({ name: roomNameSchema });

export const editRoomSchema = z.strictObject({
  name: roomNameSchema,
  /** Shown under the room's name; unchanged when absent. */
  description: lineSchema(0, 300).optional(),
  principalAgentMemberId: z.string().optional(),
});

/** Into a category (or none), before a sibling, or last. */
export const moveRoomSchema = z.strictObject({
  categoryId: z.string().nullable(),
  beforeId: z.string().nullable(),
});

export const moveRoomCategorySchema = z.strictObject({
  beforeId: z.string().nullable(),
});

/** Who a room's grant is for: one member, a role, or all of a kind. */
export const grantSubjectSchema = z.strictObject({
  kind: z.enum(["member", "group", "role"]),
  /** A member id, a role's id ("group"), or "everyone" | "member" | "agent". */
  id: z.string().min(1).max(100),
});

/** What that subject does in the room, if it sees it (D-228, D-244). */
export const roomGrantSchema = z.strictObject({
  ...grantSubjectSchema.shape,
  write: z.boolean(),
  upload: z.boolean(),
  manage: z.boolean(),
});

/** Who enters a private room: people, and roles with whoever holds them. */
export const roomEntrySchema = z.strictObject({
  memberIds: z.array(z.string().min(1)).max(200),
  roleIds: z.array(z.string().min(1)).max(200),
});

/** A room's whole settings page, read and saved at once (D-244). */
export const roomSettingsSchema = z.strictObject({
  name: roomNameSchema,
  description: lineSchema(0, 300),
  categoryId: z.string().nullable(),
  /** Who answers when a message names nobody: an agent, or a team's chief. */
  principal: z
    .strictObject({ kind: z.enum(["agent", "team"]), id: z.string().min(1) })
    .nullable(),
  /** Null when everyone in the workspace enters. */
  entry: roomEntrySchema.nullable(),
  grants: z.array(roomGrantSchema).max(200),
});

export type RoomGrant = z.infer<typeof roomGrantSchema>;
export type RoomEntry = z.infer<typeof roomEntrySchema>;
export type RoomSettings = z.infer<typeof roomSettingsSchema>;
export type CreateRoom = z.infer<typeof createRoomSchema>;
export type CreatedRoom = z.infer<typeof createdRoomSchema>;
export type EditRoom = z.infer<typeof editRoomSchema>;
export type MoveRoom = z.infer<typeof moveRoomSchema>;
