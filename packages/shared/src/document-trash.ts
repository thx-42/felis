import { z } from "zod";

/** Days a deleted file stays in the trash before it is erased. */
export const TRASH_DAYS = 30;

/** What deleting a file takes with it, shown before the person says yes. */
export const documentRemovalSchema = z.object({
  /** False when this person may not delete it. */
  allowed: z.boolean(),
  /** Facts on cards that only this file says; nobody confirmed them. */
  facts: z.array(z.object({ card: z.string(), key: z.string() })),
  /** Upcoming agenda entries made from this file. */
  reminders: z.array(z.object({ title: z.string(), start: z.string() })),
});
export type DocumentRemoval = z.infer<typeof documentRemovalSchema>;

export const trashedDocumentSchema = z.object({
  id: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  deletedBy: z.string().nullable(),
  deletedAt: z.string(),
  expiresAt: z.string(),
});
export type TrashedDocument = z.infer<typeof trashedDocumentSchema>;

export const documentTrashSchema = z.object({
  items: z.array(trashedDocumentSchema),
});

export const removedDocumentSchema = z.object({ trashId: z.string() });
export const restoredDocumentSchema = z.object({ path: z.string() });
