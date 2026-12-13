import { z } from "zod";
import { lineSchema } from "./text.ts";

/** A room's or a category's own name; its identifier is a UUID, never the name. */
export const roomNameSchema = lineSchema(1, 64);

export const createRoomSchema = z.strictObject({
  name: roomNameSchema,
  categoryId: z.string().nullable(),
  /** The agent that answers when a message names nobody. */
  principalAgentMemberId: z.string(),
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
  /** Unchanged when absent, everyone when null. */
  memberIds: z.array(z.string()).max(200).nullable().optional(),
});

/** Into a category (or none), before a sibling, or last. */
export const moveRoomSchema = z.strictObject({
  categoryId: z.string().nullable(),
  beforeId: z.string().nullable(),
});

export const moveRoomCategorySchema = z.strictObject({
  beforeId: z.string().nullable(),
});

/** Who a room's grant is for: one member, an agent group, or a whole role. */
export const grantSubjectSchema = z.strictObject({
  kind: z.enum(["member", "group", "role"]),
  /** A member id, a group id, or "owner" | "member" | "agent" for a role. */
  id: z.string().min(1).max(100),
});

/** What that subject may do in the room, over the room's default (D-228). */
export const roomGrantSchema = z.strictObject({
  ...grantSubjectSchema.shape,
  view: z.boolean(),
  write: z.boolean(),
  upload: z.boolean(),
  manage: z.boolean(),
});

export const roomAccessSchema = z.strictObject({
  grants: z.array(roomGrantSchema).max(200),
});

export type RoomGrant = z.infer<typeof roomGrantSchema>;
export type RoomAccess = z.infer<typeof roomAccessSchema>;
export type CreateRoom = z.infer<typeof createRoomSchema>;
export type CreatedRoom = z.infer<typeof createdRoomSchema>;
export type EditRoom = z.infer<typeof editRoomSchema>;
export type MoveRoom = z.infer<typeof moveRoomSchema>;
