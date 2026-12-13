import type { AgentDelegate, Locale } from "@felis/shared";
import type { provider } from "../../db/schema.ts";
import type { CliResult } from "../bridge.ts";
import type { ExecuteDeps, Job } from "../execute.ts";

/** One temporary sub-agent: where it runs, what it is asked, how it acts. */
export type SubAgent = {
  deps: ExecuteDeps;
  job: Job;
  signal: AbortSignal;
  locale: Locale;
  /** The account the sub-agent thinks with. */
  source: typeof provider.$inferSelect;
  /** The workspace's own row of it: the one whose cap its usage counts in. */
  named: typeof provider.$inferSelect;
  delegate: AgentDelegate;
  instructions: string;
  task: string;
  /** Runs one of its calls: authorized, journaled under the delegation. */
  act(call: {
    callId: string;
    toolName: string;
    input: unknown;
  }): Promise<CliResult>;
};
