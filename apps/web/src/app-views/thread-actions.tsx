import type { SidebarMember } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SessionActions } from "../sessions/session-actions.tsx";
import { SessionFinder } from "../sessions/session-finder.tsx";
import { openFinder } from "../sessions/side-view.ts";
import { Glyph } from "../shell/glyphs.tsx";
import { SideSwitch } from "../shell/side-switch.tsx";
import { MemberStack } from "./member-stack.tsx";
import { MembersDialog } from "./members-dialog.tsx";
import type { MenuEntry } from "./menu.tsx";
import { ProfileCard } from "./profile-card.tsx";

/** At the end of a conversation's header. */
export function ThreadActions({
  workspaceId,
  threadId,
  channelId,
  agent,
  members,
  name,
  sessions,
}: {
  workspaceId: string;
  threadId: string;
  channelId: string | undefined;
  agent: SidebarMember | undefined;
  /** Who is in the room; absent in a private chat. */
  members: SidebarMember[] | undefined;
  /** With whom, or in which room. */
  name: string;
  /** Opening a session or summing this one up: not where one only reads. */
  sessions: boolean;
}) {
  const { t } = useTranslation(["chat", "rooms"]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const entries: MenuEntry[] = [];
  if (members)
    entries.push({
      label: t("conversation.members"),
      onSelect: () => setOpen(true),
    });
  if (agent) {
    entries.push({
      label: t("rooms:memberRow.profile"),
      onSelect: () => setOpen(true),
    });
    const agentId = agent.agentId;
    if (agentId && !agent.theirs && !agent.retired)
      entries.push({
        label: t("rooms:memberRow.editAgent"),
        onSelect: () =>
          void navigate({ to: "/agents/$agentId", params: { agentId } }),
      });
  }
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
            <Glyph name="search" className="size-5" />
          </button>
          <SessionFinder
            workspaceId={workspaceId}
            channelId={channelId}
            threadId={threadId}
            name={name}
            writes={sessions}
          />
        </>
      )}
      <SideSwitch dm={members === undefined} />
      <SessionActions
        workspaceId={workspaceId}
        threadId={threadId}
        writes={sessions}
        extra={entries}
      />
      {open && agent ? (
        <ProfileCard
          member={agent}
          workspaceId={workspaceId}
          onClose={() => setOpen(false)}
        />
      ) : null}
      {open && members !== undefined ? (
        <MembersDialog
          members={members}
          workspaceId={workspaceId}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
