import { z } from "zod";
import {
  agentHeartbeatSchema,
  handleSchema,
  manageReportsSchema,
} from "./agent.ts";

/**
 * What a human grants an agent around the org chart (D-082, D-087); its place
 * in the chart belongs to its seat (D-131).
 */
export const agentHierarchySchema = z.strictObject({
  directLine: handleSchema.nullable(),
  heartbeat: agentHeartbeatSchema.nullable(),
  manageReports: manageReportsSchema.nullable(),
  /** It launches its goals without asking a human (D-232). */
  launchGoals: z.boolean().default(false),
});

export type AgentHierarchy = z.infer<typeof agentHierarchySchema>;
