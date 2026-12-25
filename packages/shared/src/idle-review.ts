import { z } from "zod";

/** How an agent behaves when left idle with recent threads. */
export const idleReviewModes = ["active", "discreet", "off"] as const;
export const idleReviewModeSchema = z.enum(idleReviewModes);

/** The part of the day it takes the initiative in; any quiet time when absent. */
export const initiativeWhenSchema = z.enum(["morning", "evening"]);
export type InitiativeWhen = z.infer<typeof initiativeWhenSchema>;

/** Structured state extracted from a quiet conversation. */
export const idleDigestSchema = z.object({
  summary: z.string().max(2000),
  done: z.array(z.string().max(200)).max(6),
  open: z.array(z.string().max(200)).max(6),
  canContinueAlone: z.boolean(),
});

/** Auto-summary of a quiet thread: human-readable summary plus open items. */
export const idleSummarySchema = z.object({
  title: z.string(),
  summary: z.string(),
  done: z.array(z.string()),
  open: z.array(z.string()),
  canContinueAlone: z.boolean(),
});

/** One-click proposal card to change an agent's idle-review mode. */
export const idleReviewCardSchema = z.object({
  kind: z.literal("idle_review"),
  mode: idleReviewModeSchema,
  reason: z.string().max(240).optional(),
  applied: z.boolean(),
  /** Offered by the idle review itself, not asked for by the human. */
  offer: z.boolean().optional(),
  /** "No" for now, or never offer it again. */
  declined: z.enum(["once", "forever"]).optional(),
});

/** Payload sent by a human clicking Apply on an idle-review proposal card. */
export const applyIdleReviewSchema = z.strictObject({
  mode: idleReviewModeSchema,
  messageId: z.string().min(1).optional(),
});

/** A human saying no to an idle-review proposal card. */
export const declineIdleReviewSchema = z.strictObject({
  messageId: z.string().min(1),
  forever: z.boolean().optional(),
});

export type IdleReviewMode = z.infer<typeof idleReviewModeSchema>;
export type IdleDigest = z.infer<typeof idleDigestSchema>;
export type IdleSummary = z.infer<typeof idleSummarySchema>;
export type IdleReviewCard = z.infer<typeof idleReviewCardSchema>;
export type ApplyIdleReview = z.infer<typeof applyIdleReviewSchema>;
export type DeclineIdleReview = z.infer<typeof declineIdleReviewSchema>;
