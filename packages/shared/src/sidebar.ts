import { z } from "zod";
import {
  agentFileSchema,
  agentStatusSchema,
  agentTaglineSchema,
  agentTitleSchema,
  effortSchema,
  fixedEffortSchema,
  handleSchema,
  memoryRoomSchema,
  statusNoteSchema,
} from "./agent.ts";
import { agentAppearanceSchema } from "./appearance.ts";
import { gatewayNetworks } from "./gateway.ts";
import { idleReviewModeSchema, initiativeWhenSchema } from "./idle-review.ts";
import { lineSchema } from "./text.ts";
import { workspaceSchema } from "./workspace.ts";

export const createAgentSchema = z.strictObject({
  /** The creator's own agent, in every workspace of theirs. */
  personal: z.boolean().optional(),
  handle: handleSchema,
  name: z.string().trim().min(1).max(64),
  title: agentTitleSchema.optional(),
  description: agentTaglineSchema,
  appearance: agentAppearanceSchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  effort: effortSchema.optional(),
  effortMax: fixedEffortSchema.optional(),
  body: z.string().max(20000),
});

export const updateAgentSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  title: agentTitleSchema.optional(),
  description: agentTaglineSchema,
  appearance: agentAppearanceSchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  effort: effortSchema.optional(),
  effortMax: fixedEffortSchema.optional(),
  idleReview: idleReviewModeSchema.optional(),
  /** Null: any quiet time. Left out, these two stay as they are. */
  initiativeWhen: initiativeWhenSchema.nullable().optional(),
  quietNights: z.boolean().optional(),
  memoryRoom: memoryRoomSchema.optional(),
  statusShown: agentStatusSchema.optional(),
  statusNote: statusNoteSchema.optional(),
  body: z.string().max(20000),
});

export const agentSummarySchema = z.object({
  /** One human's own agent, present in each of their workspaces. */
  personal: z.boolean().optional(),
  /** For a personal agent: whether it answers humans other than its owner. */
  answersOthers: z.boolean().optional(),
  /** Still working out who it is: its creation can be given up. */
  nascent: z.boolean().optional(),
  id: z.string(),
  workspaceId: z.string(),
  handle: z.string(),
  name: z.string(),
  title: z.string(),
  description: z.string(),
  appearance: agentAppearanceSchema,
  /** Wide image above the profile card, when one was chosen. */
  bannerUrl: z.string().nullable().optional(),
  provider: z.string(),
  model: z.string(),
  /** A run of the agent is going on now. */
  busy: z.boolean(),
  /** ISO date the agent joined its workspace, when known. */
  memberSince: z.string().optional(),
});

export const agentsSchema = z.object({ agents: z.array(agentSummarySchema) });

export const agentDetailSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  file: agentFileSchema,
  /** A personal agent: its owner (the reader, who alone may open it) and what they allow. */
  personal: z
    .object({
      owner: z.object({ handle: z.string(), name: z.string() }),
      answersOthers: z.boolean(),
      /** Every workspace it is in, and where it may use its tools (D-229). */
      places: z.array(
        workspaceSchema
          .pick({ id: true, name: true, icon: true, color: true, cat: true })
          .extend({
            avatarUrl: z.string().nullable(),
            /** Where it lives: it always may there. */
            home: z.boolean(),
            allowed: z.boolean(),
          }),
      ),
    })
    .optional(),
});

/** The wide image above an agent's profile card. */
export const agentBannerSchema = z.object({
  bannerUrl: z.string().nullable(),
});

export const createAgentResponseSchema = z.object({
  id: z.string(),
  channelId: z.string().optional(),
  threadId: z.string().optional(),
});

export const sidebarThreadSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** Never listed; erased once its reader leaves it. */
  temporary: z.boolean().optional(),
  /** Messages and finished runs not read yet (D-130). */
  unread: z.number().int().nonnegative(),
  /** Agents (member ids) writing or thinking in it right now. */
  working: z.array(z.string()),
});

export const roomCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
});

/** A new category, with the rooms moved into it. */
export const createRoomCategorySchema = z.strictObject({
  name: lineSchema(1, 64),
  roomIds: z.array(z.string()).max(200),
});

export const sidebarRoomSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  description: z.string(),
  /** Who is in a restricted room; null when everyone is. */
  memberIds: z.array(z.string()).nullable().optional(),
  /** Who sees it, and who writes or answers in it; null when everyone (D-230). */
  readerIds: z.array(z.string()).nullable(),
  writerIds: z.array(z.string()).nullable(),
  /** The reader may write in it, and manage it. */
  mayWrite: z.boolean(),
  mayManage: z.boolean(),
  /** The room's own conversation. */
  mainThreadId: z.string(),
  preview: z.string().optional(),
  previewAt: z.iso.datetime().optional(),
  previewAuthor: z.string().optional(),
  principalAgentMemberId: z.string().nullable(),
  /** The category the room sits in; none when it is at the top of the list. */
  categoryId: z.string().nullable(),
  /** The reader silenced it: no badge, no notification. */
  muted: z.boolean(),
  /** Unread of the room's own conversation. */
  unread: z.number().int().nonnegative(),
  /** Agents working in the room or any of its threads. */
  working: z.array(z.string()),
  /** Threads opened under a message, oldest first. */
  threads: z.array(sidebarThreadSchema),
});

export const sidebarMemberSchema = z.object({
  id: z.string(),
  kind: z.enum(["human", "agent"]),
  handle: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  /** Wide image above the profile card, when one was chosen. */
  bannerUrl: z.string().nullable().optional(),
  agentId: z.string().optional(),
  appearance: agentAppearanceSchema.optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  /** The line a human wrote beside an agent's status. */
  statusNote: z.string().optional(),
  nascent: z.boolean().optional(),
  /** A deleted agent: its messages still need its name and face (D-240). */
  retired: z.literal(true).optional(),
  /** A person with no felis account, who talks only through messaging apps (D-296). */
  noAccount: z.literal(true).optional(),
  /** The messaging apps a human is linked through (Gateway). */
  networks: z.array(z.enum(gatewayNetworks)).optional(),
  /** An agent that is one human's own, wherever they are. */
  personal: z.literal(true).optional(),
  /** A personal agent outside its home. */
  away: z.literal(true).optional(),
  /** Its owner does not let it use its tools and computers here (D-229). */
  toolsOff: z.literal(true).optional(),
  /** Someone else's personal agent: met in rooms, nowhere else. */
  theirs: z.literal(true).optional(),
  /** Whose personal agent it is; the member id is theirs here, if they are in. */
  owner: z
    .object({
      handle: z.string(),
      name: z.string(),
      memberId: z.string().optional(),
    })
    .optional(),
  /** A personal agent also answers humans other than its owner. */
  answersOthers: z.boolean().optional(),
  /** ISO date the member joined the workspace, when known. */
  memberSince: z.string().optional(),
});

/** What a personal agent's owner decides: whether it answers other humans. */
export const answersOthersSchema = z.strictObject({
  answersOthers: z.boolean(),
});

/** Where, besides its home, a personal agent may use its tools (D-229). */
export const worksInSchema = z.strictObject({
  workspaceIds: z.array(z.string().min(1)).max(200),
});

export const muteSchema = z.strictObject({ muted: z.boolean() });

/** What each workspace has unread in its rooms, silenced ones left out. */
export const roomUnreadSchema = z.object({
  workspaces: z.record(z.string(), z.number().int().nonnegative()),
});

export const sidebarSchema = z.object({
  categories: z.array(roomCategorySchema),
  rooms: z.array(sidebarRoomSchema),
  members: z.array(sidebarMemberSchema),
});

export type CreateAgent = z.infer<typeof createAgentSchema>;
export type UpdateAgent = z.infer<typeof updateAgentSchema>;
export type AgentSummary = z.infer<typeof agentSummarySchema>;
export type AgentDetail = z.infer<typeof agentDetailSchema>;
export type CreateAgentResponse = z.infer<typeof createAgentResponseSchema>;
export type RoomUnread = z.infer<typeof roomUnreadSchema>;
export type Sidebar = z.infer<typeof sidebarSchema>;
export type RoomCategory = z.infer<typeof roomCategorySchema>;
export type CreateRoomCategory = z.infer<typeof createRoomCategorySchema>;
export type SidebarRoom = z.infer<typeof sidebarRoomSchema>;
export type SidebarMember = z.infer<typeof sidebarMemberSchema>;
