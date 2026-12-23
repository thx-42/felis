import { z } from "zod";
import { fixedEffortSchema } from "./agent.ts";

export const projectSessionStateSchema = z.enum(["active", "merged", "closed"]);

/**
 * What a session may do without asking a human (D-176): everything asks, edits
 * are free, edits and commands are free, or nothing asks.
 */
export const sessionModeSchema = z.enum([
  "supervised",
  "edits",
  "auto",
  "full",
]);

/**
 * Who answers in a session: its agent as itself, or a bare model of one of the
 * workspace's providers, without the agent's persona (D-175).
 */
export const sessionResponderSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent") }),
  z.object({
    kind: z.literal("model"),
    provider: z.string().min(1).max(100),
    model: z.string().min(1).max(200),
    effort: fixedEffortSchema.optional(),
  }),
]);

/** A session of a project: a thread, an agent, a branch and a place (D-172). */
export const projectSessionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  threadId: z.string(),
  agentMemberId: z.string(),
  /** The thread's title. */
  title: z.string(),
  /** Null means it works on the current branch, without a worktree. */
  branch: z.string().nullable(),
  baseBranch: z.string(),
  /** Its working directory in the container. */
  path: z.string(),
  state: projectSessionStateSchema,
  responder: sessionResponderSchema,
  mode: sessionModeSchema,
  /** Its agent is at work, or waits for a human's answer (D-186). */
  activity: z.enum(["idle", "working", "waiting"]),
  /** The task card the session works for, if it was opened from one. */
  cardId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

/** Creating a session: the agent, where it works, its first words. */
export const createProjectSessionSchema = z.strictObject({
  agentMemberId: z.string().min(1),
  /** Absent: the space's code settings decide; own branch when not set there. */
  ownBranch: z.boolean().optional(),
  /** An existing branch to work on, in a worktree of its own; absent: a new one (D-224). */
  branch: z.string().min(1).max(200).optional(),
  title: z.string().trim().min(1).max(120),
  /** Absent: the agent answers as itself. */
  responder: sessionResponderSchema.optional(),
  /** Absent: Supervised on a machine without isolation, else edits accepted. */
  mode: sessionModeSchema.optional(),
  /** A card of the workspace: it follows the session, and moves on when it is merged. */
  cardId: z.string().min(1).optional(),
});

/** Ending a session, merged or not: its branch goes too unless kept. */
export const endProjectSessionSchema = z.strictObject({
  dropBranch: z.boolean().default(true),
});

/** What merging a session would bring, read without touching the repository. */
export const projectSessionReviewSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      /** For a renamed file: where it was. */
      from: z.string().optional(),
      added: z.number(),
      removed: z.number(),
    }),
  ),
  commits: z.number(),
  /** Files that would conflict with the base branch; empty when it merges cleanly. */
  conflicts: z.array(z.string()),
  /** Work in the session's folder that a merge would not bring. */
  uncommitted: z.array(z.string()),
});

/** The state of a session's files after one of its turns, kept to go back to (D-177). */
export const sessionCheckpointSchema = z.object({
  /** 1 for its first turn. */
  n: z.number().int().positive(),
  /** The run (the turn) it was taken after: the conversation goes back to there. */
  runId: z.string(),
  createdAt: z.iso.datetime(),
});

export const sessionCheckpointsSchema = z.object({
  checkpoints: z.array(sessionCheckpointSchema),
});

/** What a review looks at: the last turn, what is not committed, the commits, the whole branch. */
export const sessionDiffScopeSchema = z.enum([
  "turn",
  "uncommitted",
  "commits",
  "branch",
]);

export const sessionDiffSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      /** For a renamed file: where it was. */
      from: z.string().optional(),
      added: z.number(),
      removed: z.number(),
    }),
  ),
});

/** Committing the session's work: all it changed, under the person's message. */
export const sessionCommitSchema = z.strictObject({
  message: z.string().trim().min(1).max(2000),
});

/** Where to open a pull request, when the remote is one we know how to name. */
export const sessionPullRequestSchema = z.object({ url: z.url().nullable() });

export type SessionDiffScope = z.infer<typeof sessionDiffScopeSchema>;
export type SessionCheckpoint = z.infer<typeof sessionCheckpointSchema>;
export type SessionMode = z.infer<typeof sessionModeSchema>;
export type SessionResponder = z.infer<typeof sessionResponderSchema>;
export type ProjectSessionReview = z.infer<typeof projectSessionReviewSchema>;
export type ProjectSessionState = z.infer<typeof projectSessionStateSchema>;
export type ProjectSession = z.infer<typeof projectSessionSchema>;
export type CreateProjectSession = z.infer<typeof createProjectSessionSchema>;

/**
 * What a conversation changed, grouped for the list and the race panel: the
 * lines of its branch (or its checkpoints once the folder is gone), how long
 * its turns took, its pull request when Git knows it.
 */
export const sessionChangeSchema = z.object({
  sessionId: z.string(),
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  files: z.number().int().nonnegative(),
  /** False when Git could not read the conversation's changes. */
  measured: z.boolean(),
  /** The pull request's number when the server knows it. */
  pullRequest: z.number().int().positive().nullable(),
  /** The time its turns ran for, in milliseconds. */
  durationMs: z.number().int().nonnegative(),
  /** What its turns cost when a price is known. */
  cost: z.number().nonnegative().nullable(),
});

export const projectSessionChangesSchema = z.object({
  changes: z.array(sessionChangeSchema),
});

export type SessionChange = z.infer<typeof sessionChangeSchema>;
