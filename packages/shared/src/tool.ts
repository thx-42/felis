import { z } from "zod";

/** Seeing and driving the screen of the agent's own computer. */
export const screenToolNames = [
  "screen_open",
  "screen_screenshot",
  "screen_click",
  "screen_move",
  "screen_drag",
  "screen_scroll",
  "screen_type",
  "screen_key",
] as const;

export type ScreenToolName = (typeof screenToolNames)[number];

export function isScreenToolName(name: string): name is ScreenToolName {
  return screenToolNames.some((known) => known === name);
}

/** The tools an agent with a computer can call. */
export const computerToolNames = [
  "bash",
  "read_file",
  "write_file",
  "edit_file",
  "python",
  "lsp",
  ...screenToolNames,
] as const;

export const lspActions = [
  "diagnostics",
  "definition",
  "references",
  "hover",
  "symbols",
] as const;

export type ComputerToolName = (typeof computerToolNames)[number];

export function isComputerToolName(name: string): name is ComputerToolName {
  return computerToolNames.some((known) => known === name);
}

/** The tool that hands a task to a temporary sub-agent. */
export const delegateToolName = "delegate_task";

export const toolCallStatusSchema = z.enum([
  /** Waiting for a human to allow or deny it. */
  "pending",
  "running",
  "done",
  "error",
  "denied",
]);

export const toolCallSchema = z.object({
  id: z.string(),
  runId: z.string(),
  /** The delegation whose sub-agent made this call. */
  parentId: z.string().optional(),
  /** A computer tool, or an MCP server's `<server>__<tool>`. */
  toolName: z.string(),
  /** The call in one string: the command, the path or the arguments. */
  summary: z.string(),
  /** Its arguments, long ones cut. */
  input: z.record(z.string(), z.unknown()).optional(),
  /** The MCP server it went to, and the tool's own title if it has one. */
  source: z
    .object({
      server: z.string(),
      title: z.string(),
      tool: z.string().optional(),
    })
    .optional(),
  status: toolCallStatusSchema,
  /** Output shown when the line is unfolded, already cut to a readable size. */
  output: z.string().nullable(),
  exitCode: z.number().int().nullable(),
  /** What the server of a pending call asks the human to confirm. */
  confirmation: z.string().optional(),
  /** Why the guard doubted this call, so the human decides knowing it (D-227). */
  guard: z.string().optional(),
  /**
   * A pending ask the asker's role wanted a yes for (D-298): the members who
   * decide it, those who answered, and how many said yes.
   */
  role: z
    .object({
      mode: z.enum(["first", "all"]),
      /** The member the agent works for, who asked. */
      askerMemberId: z.string().nullable(),
      deciders: z.array(z.string()),
      voted: z.array(z.string()),
      yes: z.number().int(),
    })
    .optional(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});

export const toolDecisionSchema = z.strictObject({
  decision: z.enum(["allow", "deny", "always"]),
  /** Why it was denied, passed on to the agent. */
  reason: z.string().trim().max(2000).optional(),
});

export type ToolCallStatus = z.infer<typeof toolCallStatusSchema>;
export type ToolCall = z.infer<typeof toolCallSchema>;
export type ToolDecision = z.infer<typeof toolDecisionSchema>;
