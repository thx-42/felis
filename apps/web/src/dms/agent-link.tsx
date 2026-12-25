import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { latestSession } from "../sessions/latest.ts";
import type { DmEntry } from "./dm-list.ts";
import { DmMenu } from "./dm-menu.tsx";
import { useDmSender } from "./use-dm-sender.ts";

/** Whether the conversation on screen is one of this agent's. */
export const isOpen = ({ dm }: DmEntry, threadId: string | undefined) =>
  dm?.threads.some((thread) => thread.id === threadId) ?? false;

/** Leads to an agent's conversation, opened at the first click if never written. */
export function AgentLink({
  entry,
  threadId,
  className,
  label,
  tour,
  onOpen,
  children,
}: {
  entry: DmEntry;
  threadId?: string | undefined;
  className: string;
  /** When what it holds does not say the agent's name. */
  label?: string;
  tour?: string | undefined;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const { agent, dm } = entry;
  const { error, sendDm } = useDmSender(agent.workspaceId, () => onOpen?.());
  const main = dm?.threads[0];
  const failed =
    error === undefined ? null : (
      <span role="alert" className="px-2 text-xs text-danger">
        {error}
      </span>
    );
  if (dm === undefined || main === undefined) {
    return (
      <>
        <button
          type="button"
          className={className}
          aria-label={label}
          data-tour={tour}
          onClick={() => void sendDm(agent.id)}
        >
          {children}
        </button>
        {failed}
      </>
    );
  }
  return (
    <DmMenu dm={dm}>
      <Link
        to="/w/$workspaceId/t/$threadId"
        params={{
          workspaceId: dm.workspaceId,
          threadId: latestSession(dm.threads, main.id),
        }}
        className={className}
        aria-label={label}
        data-tour={tour}
        aria-current={isOpen(entry, threadId) ? "page" : undefined}
        onClick={() => onOpen?.()}
      >
        {children}
      </Link>
    </DmMenu>
  );
}
