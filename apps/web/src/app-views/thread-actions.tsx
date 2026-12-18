import type { SidebarMember } from "@felis/shared";
import { SessionActions } from "../sessions/session-actions.tsx";
import { SessionFinder } from "../sessions/session-finder.tsx";
import { SideSwitch } from "../shell/side-switch.tsx";
import { MemberStack } from "./member-stack.tsx";

/** At the end of a conversation's header. */
export function ThreadActions({
  workspaceId,
  threadId,
  channelId,
  members,
  sessions,
}: {
  workspaceId: string;
  threadId: string;
  channelId: string | undefined;
  /** Who is in the room; absent in a private chat. */
  members: SidebarMember[] | undefined;
  /** Opening a session or summing this one up: not where one only reads. */
  sessions: boolean;
}) {
  return (
    <>
      {members === undefined ? null : (
        // Wider screens show them beside the conversation, from the top bar.
        <span className="lg:hidden">
          <MemberStack members={members} workspaceId={workspaceId} />
        </span>
      )}
      {channelId === undefined ? null : (
        <SessionFinder
          workspaceId={workspaceId}
          channelId={channelId}
          threadId={threadId}
        />
      )}
      <SideSwitch />
      <SessionActions
        workspaceId={workspaceId}
        threadId={threadId}
        finder={channelId !== undefined}
        writes={sessions}
      />
    </>
  );
}
