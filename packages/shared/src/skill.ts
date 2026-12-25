import { z } from "zod";

/** A skill folder name: lowercase, digits and dashes. */
export const skillNameSchema = z.string().regex(/^[a-z][a-z0-9-]{1,63}$/);

export const skillSummarySchema = z.object({
  name: skillNameSchema,
  description: z.string().min(1).max(1024),
});

export const skillSchema = skillSummarySchema.extend({
  body: z.string().max(50000),
});

export const skillsSchema = z.object({ skills: z.array(skillSummarySchema) });

export const saveSkillSchema = z.strictObject({
  description: z.string().trim().min(1).max(1024),
  body: z.string().max(50000),
  /** A new skill: an existing one must not be replaced. */
  create: z.boolean().optional(),
  /** The skill as it was opened: one changed since is kept. */
  before: z
    .strictObject({ description: z.string(), body: z.string() })
    .optional(),
});

/** Who wrote a revision, or used a skill. */
export const skillAuthorSchema = z.object({
  memberId: z.string(),
  /** The agent's handle, or the human's display name. */
  name: z.string(),
  /** The agent row, null for a human. */
  agentId: z.string().nullable(),
});

export const skillUserSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  uses: z.number().int().nonnegative(),
  lastUsedAt: z.number(),
});

export const skillMetaSchema = z.object({
  createdBy: skillAuthorSchema.nullable(),
  createdAt: z.number().nullable(),
  updatedBy: skillAuthorSchema.nullable(),
  updatedAt: z.number().nullable(),
  uses: z.number().int().nonnegative(),
  lastUsedAt: z.number().nullable(),
  usedBy: z.array(skillUserSchema),
});

export const skillListItemSchema = skillSummarySchema.extend({
  meta: skillMetaSchema,
});

export const skillListSchema = z.object({
  skills: z.array(skillListItemSchema),
});

export const skillRevisionActionSchema = z.enum([
  "create",
  "update",
  "delete",
  "restore",
]);

export const skillRevisionSchema = z.object({
  id: z.string(),
  action: skillRevisionActionSchema,
  author: skillAuthorSchema.nullable(),
  description: z.string(),
  body: z.string(),
  createdAt: z.number(),
});

export const skillHistorySchema = z.object({
  revisions: z.array(skillRevisionSchema),
});

export const restoreSkillSchema = z.strictObject({
  revisionId: z.string().min(1),
});

export type SkillSummary = z.infer<typeof skillSummarySchema>;
export type Skill = z.infer<typeof skillSchema>;
export type SaveSkill = z.infer<typeof saveSkillSchema>;
export type SkillAuthor = z.infer<typeof skillAuthorSchema>;
export type SkillUser = z.infer<typeof skillUserSchema>;
export type SkillMeta = z.infer<typeof skillMetaSchema>;
export type SkillListItem = z.infer<typeof skillListItemSchema>;
export type SkillList = z.infer<typeof skillListSchema>;
export type SkillRevisionAction = z.infer<typeof skillRevisionActionSchema>;
export type SkillRevision = z.infer<typeof skillRevisionSchema>;
export type SkillHistory = z.infer<typeof skillHistorySchema>;
export type RestoreSkill = z.infer<typeof restoreSkillSchema>;
