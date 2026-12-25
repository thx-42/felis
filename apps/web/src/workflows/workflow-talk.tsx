import type { SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Conversation } from "../chat/conversation.tsx";
import { IconButton } from "../kit/bits.tsx";
import { Face } from "../shell/faces.tsx";
import type { WorkflowTalk } from "./use-workflow-talk.ts";

/** Beside the automation, what is said about it and nothing else. */
export function WorkflowTalkPanel({
  workspaceId,
  name,
  members,
  talk,
}: {
  workspaceId: string;
  name: string;
  members: readonly SidebarMember[];
  talk: WorkflowTalk;
}) {
  const { t } = useTranslation("workflows");
  const { conversation, open, setOpen } = talk;
  if (!open || conversation === undefined) return null;
  const agent = members.find(({ id }) => id === conversation.agentMemberId);
  return (
    <aside className="wf-talk" aria-label={t("ask.conversation")}>
      <header>
        {agent === undefined ? null : (
          <Face who={{ ...agent, name: agent.displayName }} size={26} />
        )}
        <b>{agent?.displayName ?? t("ask.conversation")}</b>
        <IconButton
          name="x"
          label={t("ask.close")}
          onClick={() => setOpen(false)}
        />
      </header>
      <div className="wf-talk-body">
        <Conversation
          key={conversation.threadId}
          headless
          workspaceId={workspaceId}
          threadId={conversation.threadId}
          title={name}
          to={agent?.displayName ?? name}
          members={[...members]}
          responder={agent}
          // An automation has one conversation: `/new` leaves it.
          onNewSession={async () => setOpen(false)}
        />
      </div>
    </aside>
  );
}
