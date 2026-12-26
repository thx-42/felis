import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";
import { cardSchema } from "./card.ts";
import { lineSchema } from "./text.ts";

export const threadTitleSchema = z.strictObject({
  title: lineSchema(1, 120),
});

/** A thread opened by `/new`; without a title it is numbered. */
export const newThreadSchema = z.strictObject({
  title: lineSchema(1, 120).optional(),
});

export const messageBodyMaxLength = 20_000;

/** How many files one message may carry. */
export const messageFilesMaxCount = 10;

const messageBodySchema = z
  .string()
  .min(1)
  .max(messageBodyMaxLength)
  .refine((value) => value.trim().length > 0, { message: "empty body" });

/** One's message asked again in a new thread, rewritten when `bodyMd` is set. */
export const forkMessageSchema = z.strictObject({
  bodyMd: messageBodySchema.optional(),
});

/** What a message names apart from its text, by id (D-048, D-049). */
export const mentionsSchema = z.strictObject({
  /** Members: a named agent is woken up. */
  members: z.array(z.string().min(1)).max(10).default([]),
  /** Files sent earlier in the workspace, given to the agent. */
  files: z.array(z.string().min(1)).max(messageFilesMaxCount).default([]),
  /** Artifacts (apps, designs) the agent reads and may change. */
  artifacts: z.array(z.string().min(1)).max(10).default([]),
  /** Cards of the task board the agent reads, by id (D-133). */
  cards: z.array(z.string().min(1)).max(10).default([]),
  /** Projects of the workspace, named as #name (D-141). */
  projects: z.array(z.string().min(1)).max(5).optional(),
  /** Notes of the library, by path, given to the agent to read (D-180). */
  notes: z.array(z.string().min(1).max(500)).max(10).optional(),
  /** Skills the agent must apply for this turn. */
  skills: z.array(z.string().min(1).max(64)).max(5).default([]),
  /** Groups of agents: each group's chief is woken (D-131). */
  groups: z.array(z.string().min(1)).max(5).optional(),
});

/** While the agent works: steer it now, or wait for its run to end. */
export const deliverySchema = z.enum(["now", "later"]);

export const postMessageSchema = z.strictObject({
  bodyMd: messageBodySchema,
  mentions: mentionsSchema.optional(),
  /** The message it answers, in the same thread. */
  replyToId: z.string().min(1).optional(),
  /** The cat the human dressed to answer a question about the agent's look. */
  look: agentAppearanceSchema.optional(),
  /** Only matters while an agent works; "later" by default. */
  delivery: deliverySchema.optional(),
});

export const markReadSchema = z.strictObject({
  messageId: z.string().min(1),
});

export const threadSchema = z.object({
  id: z.string(),
  title: z.string(),
  createdAt: z.iso.datetime(),
});

export const messageSchema = z.object({
  id: z.string(),
  authorMemberId: z.string(),
  bodyMd: z.string(),
  runId: z.string().nullable(),
  /** Sent through an interface: the agent reads it, the thread hides it. */
  hidden: z.boolean().optional(),
  createdAt: z.iso.datetime(),
  card: cardSchema.nullable(),
  mentions: mentionsSchema,
  /** The message it answers, as on Discord. */
  replyToId: z.string().optional(),
  /** The human an agent wrote it for, in their place (D-427). */
  forMemberId: z.string().optional(),
  /** Sent while an agent worked and not read by it yet: waits its turn. */
  pending: z.enum(["now", "later"]).optional(),
});

export const messagesSchema = z.object({
  messages: z.array(messageSchema),
});

export const dmResponseSchema = z.object({
  channelId: z.string(),
  threadId: z.string(),
});

export const dmThreadSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The private conversation itself, not a thread of it. */
  main: z.boolean(),
  preview: z.string().optional(),
  previewAt: z.iso.datetime().optional(),
  temporary: z.boolean().optional(),
  unread: z.number().int().nonnegative(),
});

export const dmSchema = z.object({
  channelId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  unread: z.number().int().nonnegative(),
  muted: z.boolean(),
  threads: z.array(dmThreadSchema),
});

export const dmsSchema = z.object({
  dms: z.array(dmSchema),
});

export const handleAvailabilitySchema = z.object({
  available: z.boolean(),
});

export type Mentions = z.infer<typeof mentionsSchema>;
export type PostMessage = z.infer<typeof postMessageSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
export type Thread = z.infer<typeof threadSchema>;
export type Message = z.infer<typeof messageSchema>;
export type DmResponse = z.infer<typeof dmResponseSchema>;
export type Dm = z.infer<typeof dmSchema>;
export type DmThread = z.infer<typeof dmThreadSchema>;
export type HandleAvailability = z.infer<typeof handleAvailabilitySchema>;
