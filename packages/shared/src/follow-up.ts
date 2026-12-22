import { z } from "zod";

/** What was done after a document: what the agent did and what the person chose. */
export const followUpCalendarStateSchema = z.enum(["alone", "chosen"]);

export const followUpDoneSchema = z.strictObject({
  calendar: followUpCalendarStateSchema.nullable(),
  reminder: z.boolean(),
  mail: z.boolean(),
});
export type FollowUpDone = z.infer<typeof followUpDoneSchema>;

/** A follow-up proposed after reading a document, as Today reads it. */
export const followUpSchema = z.object({
  id: z.string(),
  status: z.enum(["proposed", "done", "dismissed"]),
  title: z.string(),
  document: z.object({
    path: z.string(),
    name: z.string(),
  }),
  dueDate: z.string().nullable(),
  dueConfidence: z.int().min(0).max(100),
  replyTo: z.email().nullable(),
  replyConfidence: z.int().min(0).max(100),
  /** What the agent asks before it can help (D-307). */
  question: z.string().nullable(),
  /** The reply or letter the agent wrote for it; nothing sent it (D-358). */
  draft: z.string().nullable(),
  /** The agent thinks a draft could help, and waits for a yes to write it. */
  draftOffered: z.boolean(),
  done: followUpDoneSchema,
});
export type FollowUp = z.infer<typeof followUpSchema>;

/** What the person chose in Today's follow-up card. */
export const followUpDecideSchema = z.strictObject({
  calendar: z.boolean(),
  reminder: z.boolean(),
  mail: z.boolean(),
  text: z.string().trim().max(4_000).optional(),
  /** The draft as the person left it, to send as the reply. */
  draft: z.string().trim().min(1).max(4_000).optional(),
});
export type FollowUpDecide = z.infer<typeof followUpDecideSchema>;
