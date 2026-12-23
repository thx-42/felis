import type { GoalNotice } from "../goals/goal-turns.ts";
import type { AccountNotice } from "../push/account-notice.ts";
import type { Job } from "./execute.ts";

/** How an agent's message reaches another agent (D-082). */
export type Peers = {
  /** Runs the agent in the thread; resolves with the run's id once it stopped. */
  work(
    threadId: string,
    agentMemberId: string,
    /** Who the request is for, when a human is behind it; null if nobody. */
    requester?: string | null,
  ): Promise<string>;
  /** Whether a run is going on in the thread. */
  busy(threadId: string): boolean;
};

/** What a human is told of while they look elsewhere. */
export type RunNotices = {
  /** The guard blocked a login (D-096). */
  guardBlocked(job: Job, reason: string): void;
  /** A goal needs them, or is reached (D-232). */
  goal?(goalId: string, what: GoalNotice): void;
  /** A role's ask was decided: the others who could decide hear by whom (D-298). */
  approvalClosed?(toolCallId: string, byUserId: string, allow: boolean): void;
  /** An account handed over, or the month's cap is near (D-400). */
  account?(workspaceId: string, notice: AccountNotice): void;
};
