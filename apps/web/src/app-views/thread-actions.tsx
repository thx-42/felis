import type { SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SessionActions } from "../sessions/session-actions.tsx";
import { SessionFinder } from "../sessions/session-finder.tsx";
import { openFinder } from "../sessions/side-view.ts";
import { Glyph } from "../shell/glyphs.tsx";
import { SideSwitch } from "../shell/side-switch.tsx";
import { MemberStack } from "./member-stack.tsx";
import { MembersDialog } from "./members-dialog.tsx";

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
  const [membersOpen, setMembersOpen] = useState(false);
  return (
    <>
      {members === undefined ? null : (
        // Wider screens show them beside the conversation, from the top bar.
        <span className="hidden md:flex lg:hidden">
          <MemberStack members={members} workspaceId={workspaceId} />
        </span>
      )}
      {channelId === undefined ? null : (
        <>
          <button
            type="button"
            className="icon-btn size-[var(--touch)] flex-none md:hidden"
            title={t("sessions.title")}
            aria-label={t("sessions.title")}
            aria-haspopup="dialog"
            onClick={() => openFinder()}
          >
            <Glyph name="history" className="size-5" />
          </button>
          <SessionFinder
            workspaceId={workspaceId}
            channelId={channelId}
            threadId={threadId}
          />
        </>
      )}
      <SideSwitch />
      <SessionActions
        workspaceId={workspaceId}
        threadId={threadId}
        writes={sessions}
        onMembers={
          members === undefined ? undefined : () => setMembersOpen(true)
        }
      />
      {membersOpen && members !== undefined ? (
        <MembersDialog
          members={members}
          workspaceId={workspaceId}
          onClose={() => setMembersOpen(false)}
        />
      ) : null}
    </>
  );
}
