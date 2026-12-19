import { z } from "zod";

/** What kind of knowledge a memory is (D-092). */
export const memoryTypes = [
  "permanent",
  "mentioned",
  "inferred",
  "temporary",
] as const;
export const memoryTypeSchema = z.enum(memoryTypes);

/** How sure a deduced memory is. */
export const memoryConfidenceSchema = z.enum(["sure", "likely", "guess"]);

export const memoryTextSchema = z.string().trim().min(1).max(500);

const isoDate = z.iso.datetime();

/** Where a memory was noted: the Felis app or a Gateway network. */
export const memoryPlatforms = [
  "felis",
  "telegram",
  "discord",
  "whatsapp",
  "imessage",
  "matrix",
  "slack",
] as const;
export const memoryPlatformSchema = z.enum(memoryPlatforms);

/** A memory as a human writes it from the library. */
export const saveMemorySchema = z.strictObject({
  /** The agent whose memory it is; null for the workspace's shared one. */
  ownerMemberId: z.string().nullable(),
  type: memoryTypeSchema,
  confidence: memoryConfidenceSchema.nullable().default(null),
  pinned: z.boolean().default(false),
  text: memoryTextSchema,
  /** Required for a temporary memory. */
  expiresAt: isoDate.nullable().default(null),
  /** True when the memory only applies on its origin platform. */
  platformOnly: z.boolean().optional(),
});

export const memorySchema = z.object({
  id: z.string(),
  ownerMemberId: z.string().nullable(),
  type: memoryTypeSchema,
  confidence: memoryConfidenceSchema.nullable(),
  pinned: z.boolean(),
  text: z.string(),
  authorMemberId: z.string(),
  /** The conversation it came from, if any. */
  sourceThreadId: z.string().nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
  expiresAt: isoDate.nullable(),
  expired: z.boolean(),
  /** Whether it is in the prompt right now. */
  injected: z.boolean(),
});

export const memoriesSchema = z.object({
  memories: z.array(memorySchema),
  /** Tokens the injected memories of this scope take, and the scope's budget. */
  usedTokens: z.int(),
  budgetTokens: z.int(),
});

/** « Que voit l'agent ? » : the block as it enters its prompt. */

export type MemoryPlatform = z.infer<typeof memoryPlatformSchema>;
export type MemoryType = z.infer<typeof memoryTypeSchema>;
export type MemoryConfidence = z.infer<typeof memoryConfidenceSchema>;
export type SaveMemory = z.infer<typeof saveMemorySchema>;
export type MemoryView = z.infer<typeof memorySchema>;
