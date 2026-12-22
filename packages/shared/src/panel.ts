import { z } from "zod";
import { agentAppearanceSchema } from "./appearance.ts";
import { choicesCardSchema } from "./card.ts";
import { providerPresetSchema } from "./provider.ts";
import { sidebarMemberSchema } from "./sidebar.ts";
import { toolCallSchema } from "./tool.ts";

/** What the Mac's menu-bar panel shows, across every workspace of the reader. */

const panelAgentSchema = z.object({
  memberId: z.string(),
  name: z.string(),
  appearance: agentAppearanceSchema,
});

const where = {
  runId: z.string(),
  threadId: z.string(),
  workspaceId: z.string(),
  agent: panelAgentSchema,
  /** The reader asked for this run: what their phone follows (D-387). */
  mine: z.boolean(),
};

/** A run stopped until this reader decides or answers. */
export const panelNeedSchema = z.discriminatedUnion("kind", [
  z.object({
    ...where,
    kind: z.literal("approval"),
    at: z.iso.datetime(),
    call: toolCallSchema,
  }),
  z.object({
    ...where,
    kind: z.literal("question"),
    at: z.iso.datetime(),
    question: z.string(),
    card: choicesCardSchema.optional(),
  }),
]);

export const panelSchema = z.object({
  needs: z.array(panelNeedSchema),
  working: z.array(
    z.object({
      ...where,
      title: z.string(),
      /** "writing", the tool being used, or null when thinking. */
      doing: z.string().nullable(),
      startedAt: z.iso.datetime(),
    }),
  ),
  done: z.array(
    z.object({
      ...where,
      title: z.string(),
      failed: z.boolean(),
      endedAt: z.iso.datetime(),
    }),
  ),
  /** The next thing planned within a day. */
  next: z
    .object({
      title: z.string(),
      start: z.iso.datetime(),
      workspaceId: z.string(),
    })
    .nullable(),
});

export const panelQuerySchema = z.object({
  /** The reader's midnight: what ended since then is "done today". */
  since: z.iso.datetime(),
});

export type Panel = z.infer<typeof panelSchema>;
export type PanelNeed = z.infer<typeof panelNeedSchema>;

/** One allowance of an account, and how much of it is used. */
export const limitWindowSchema = z.object({
  period: z.enum(["fiveHours", "day", "week", "month", "total", "cap"]),
  usedPercent: z.number().min(0).max(100),
  resetsAt: z.iso.datetime().nullable(),
});

export const accountLimitSchema = z.object({
  id: z.string(),
  preset: providerPresetSchema,
  name: z.string(),
  windows: z.array(limitWindowSchema),
  /** Money left, for the services that sell credit. */
  balance: z.object({ amount: z.number(), currency: z.string() }).nullable(),
  /** Tokens felis itself used with this account this calendar month. */
  tokens: z.number().int().nonnegative(),
  /** The service did not answer. */
  unavailable: z.boolean(),
});

export const accountLimitsSchema = z.object({
  accounts: z.array(accountLimitSchema),
});

export type LimitWindow = z.infer<typeof limitWindowSchema>;
export type AccountLimit = z.infer<typeof accountLimitSchema>;

export const activityActionSchema = z.enum([
  "write_note",
  "create_artifact",
  "finish_goal",
  "write_file",
  "edit_file",
  "bash",
  "read_file",
]);

export const activitySchema = z.array(
  z.object({
    id: z.string(),
    threadId: z.string(),
    workspaceId: z.string(),
    title: z.string(),
    author: sidebarMemberSchema,
    excerpt: z.string(),
    actions: z.array(activityActionSchema).optional(),
    runId: z.string().nullable(),
    direct: z.boolean(),
    at: z.iso.datetime(),
  }),
);
