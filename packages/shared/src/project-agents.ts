import { z } from "zod";
import { projectPathSchema } from "./project-files.ts";

/** What an agent may do in a project (D-141): nothing, read, or change it. */
export const projectAgentRightSchema = z.enum(["none", "read", "edit"]);

/** The agents of a workspace and their right on one project. */
export const projectAgentRightsSchema = z.object({
  agents: z.array(
    z.object({ agentId: z.string(), right: projectAgentRightSchema }),
  ),
});

/** A human gives an agent a right on a project, or takes it back. */
export const setProjectAgentRightSchema = z.strictObject({
  right: projectAgentRightSchema,
});

/** The project's lead (D-168): an agent, or a group (answered by its chief). */
export const projectLeadValueSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("agent"), memberId: z.string().min(1) }),
  z.strictObject({ kind: z.literal("group"), groupId: z.string().min(1) }),
]);

export const projectLeadSchema = z.object({
  lead: projectLeadValueSchema.nullable(),
});

export const setProjectLeadSchema = z.strictObject({
  lead: projectLeadValueSchema.nullable(),
});

/** One write of an agent in a project's file: where its cursor went. */
export const agentEditSchema = z.object({
  projectId: z.string(),
  path: projectPathSchema,
  /** The lines written, counted from 1 in the file as it is now. */
  startLine: z.number().int().min(1),
  endLine: z.number().int().min(1),
  agentMemberId: z.string(),
  at: z.iso.datetime(),
});

export const agentEditsSchema = z.object({ edits: z.array(agentEditSchema) });

/**
 * The tools an agent uses in a project's environment. Apart from the
 * computer's `bash`, `read_file`…: an agent may have both, and each call says
 * which project it is for.
 */
export const projectToolNames = [
  "project_bash",
  "project_read_file",
  "project_write_file",
  "project_edit_file",
  "project_apply_patch",
  "project_glob",
  "project_grep",
  "git_branch",
  "git_reset",
  "git_push",
] as const;

/** A project's conversation (D-141), opened at its first reading. */
export const projectThreadSchema = z.object({ threadId: z.string() });

/**
 * The project whose conversation a thread is, or null for any other thread;
 * `forArtifact`: an artifact is made there, on its own page (D-241);
 * `artifact`: it is the conversation of one born elsewhere (D-245).
 */
export const threadProjectSchema = z.object({
  projectId: z.string().nullable(),
  forArtifact: z.boolean(),
  /** The automation it is about (D-415). */
  workflowId: z.string().nullable().default(null),
  artifact: z.object({ id: z.string(), birthThreadId: z.string() }).nullable(),
});

export type ProjectThread = z.infer<typeof projectThreadSchema>;
export type ProjectAgentRight = z.infer<typeof projectAgentRightSchema>;
export type ProjectAgentRights = z.infer<typeof projectAgentRightsSchema>;
export type AgentEdit = z.infer<typeof agentEditSchema>;
export type ProjectToolName = (typeof projectToolNames)[number];
export type ProjectLead = z.infer<typeof projectLeadSchema>;
