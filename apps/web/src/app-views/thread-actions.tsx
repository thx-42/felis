import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { SessionActions } from "../sessions/session-actions.tsx";
import { SessionFinder } from "../sessions/session-finder.tsx";
import { openFinder } from "../sessions/side-view.ts";
import { Button } from "../ui/button.tsx";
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
  const { t } = useTranslation("chat");
  return (
    <>
      {members === undefined ? null : (
        // Wider screens show them beside the conversation, from the top bar.
        <span className="lg:hidden">
          <MemberStack members={members} workspaceId={workspaceId} />
        </span>
      )}
      {channelId === undefined ? null : (
        <>
          {/* A phone has no top bar to open the sessions from. */}
          <Button
            size="sm"
            variant="secondary"
            className="md:hidden"
            onClick={() => openFinder()}
          >
            {t("sessions.title")}
          </Button>
          <SessionFinder
            workspaceId={workspaceId}
            channelId={channelId}
            threadId={threadId}
          />
        </>
      )}
      {sessions ? (
        <SessionActions workspaceId={workspaceId} threadId={threadId} />
      ) : null}
    </>
  );
}
