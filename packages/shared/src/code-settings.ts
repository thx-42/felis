import { z } from "zod";
import { gitBranchNameSchema } from "./project-git.ts";
import {
  sessionModeSchema,
  sessionResponderSchema,
} from "./project-sessions.ts";

/** What a new conversation's branch starts with, keeping today's name. */
export const defaultBranchPrefix = "session/";

/**
 * A safe start for a branch name: with a suffix, Git accepts it as a branch.
 * It refuses what Git refuses: spaces, control characters, `..`, `@{`, `//`,
 * `~^:?*[\`, and a name starting with `-` or `/`.
 */
export const branchPrefixSchema = z
  .string()
  .min(1)
  .max(60)
  .refine((prefix) => gitBranchNameSchema.safeParse(`${prefix}aaa`).success);

/** Where a new code conversation works: on its own branch, or on the current one. */
export const newSessionBranchSchema = z.enum(["own", "current"]);

/** What a space decided for its code conversations. */
export const codeSettingsSchema = z.strictObject({
  /** Where a new conversation works; own is its own branch (the default). */
  newSessionBranch: newSessionBranchSchema.default("own"),
  /** What its branch starts with; `session/` is today's name. */
  branchPrefix: branchPrefixSchema.default(defaultBranchPrefix),
  /** Pre-checks « Delete branch » when merging a session. */
  dropBranchOnMerge: z.boolean().default(true),
  /** What a new conversation may do unasked; null keeps the machine's default. */
  defaultMode: sessionModeSchema.nullable().default(null),
  /** Who answers a new conversation; null means its agent. */
  defaultResponder: sessionResponderSchema.nullable().default(null),
});

export const codeSettingsViewSchema = z.object({
  settings: codeSettingsSchema,
  canEdit: z.boolean(),
});

export type NewSessionBranch = z.infer<typeof newSessionBranchSchema>;
export type CodeSettings = z.infer<typeof codeSettingsSchema>;
export type CodeSettingsView = z.infer<typeof codeSettingsViewSchema>;
