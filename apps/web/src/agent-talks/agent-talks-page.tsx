import { type AgentTalk, type SidebarMember, z } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Conversation } from "../chat/conversation.tsx";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useAgentTalks } from "./queries.ts";
import { TalkInfo } from "./talk-info.tsx";

/** `thread`: the exchange open; the newest when absent. */
export const agentTalksSearchSchema = z.object({
  thread: z.string().optional().catch(undefined),
});

function TalkLink({
  workspaceId,
  talk,
  members,
  current,
}: {
  workspaceId: string;
  talk: AgentTalk;
  members: readonly SidebarMember[];
  current: boolean;
}) {
  const people = talk.agents.map((agent) =>
    members.find((member) => member.id === agent.memberId),
  );
  return (
    <Link
      to="/w/$workspaceId/agent-talks"
      params={{ workspaceId }}
      search={{ thread: talk.threadId }}
      aria-current={current ? "page" : undefined}
      className={cn("row h-[60px] no-underline", current && "on")}
    >
      <span className="flex flex-none -space-x-2.5">
        {people.map((member, index) => (
          <MemberAvatar
            key={talk.agents[index]?.memberId}
            member={member}
            size={30}
          />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block truncate font-medium">
          {people
            .map(
              (member, index) =>
                member?.displayName ?? talk.agents[index]?.handle,
            )
            .join(" · ")}
        </strong>
        <small className="t3 block truncate text-xs">
          {talk.lastMessage?.bodyMd ?? ""}
        </small>
      </span>
    </Link>
  );
}

/** Every conversation two agents hold: read it, step in, or stop it (D-082). */
export function AgentTalksPage({
  workspaceId,
  thread,
}: {
  workspaceId: string;
  thread: string | undefined;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const talks = useAgentTalks(workspaceId);
  const stop = useMutation({
    mutationFn: (runId: string) =>
      api(`/api/runs/${encodeURIComponent(runId)}/cancel`, z.unknown(), {
        body: {},
      }),
  });
  const sidebar = useSidebar(workspaceId);
  const members = sidebar.data?.members ?? [];
  const list = talks.data?.talks ?? [];
  const open = list.find((talk) => talk.threadId === thread) ?? list[0];
  if (talks.error) {
    return (
      <p role="alert" className="p-6 text-sm text-danger">
        {errorText(talks.error)}
      </p>
    );
  }
  if (!talks.data)
    return <p className="t3 p-6 text-sm">{t("common:loading")}</p>;
  if (!open)
    return <p className="t3 p-6 text-center text-sm">{t("talks.empty")}</p>;

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <nav
        aria-label={t("talks.list")}
        className="flex max-h-[38vh] w-full flex-none flex-col gap-0.5 overflow-y-auto border-b border-line px-2.5 py-3.5 md:max-h-none md:w-[340px] md:border-r md:border-b-0"
      >
        {list.map((talk) => (
          <TalkLink
            key={talk.threadId}
            workspaceId={workspaceId}
            talk={talk}
            members={members}
            current={talk.threadId === open.threadId}
          />
        ))}
      </nav>
      <Conversation
        key={open.threadId}
        workspaceId={workspaceId}
        threadId={open.threadId}
        title={t("talks.title")}
        members={members}
        aside={(state) => (
          <TalkInfo
            talk={open}
            members={members}
            state={state}
            onStop={stop.mutate}
            error={stop.error}
          />
        )}
      />
    </div>
  );
}
