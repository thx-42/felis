import { type AgentTalk, type SidebarMember, z } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Conversation } from "../chat/conversation.tsx";
import { IconButton } from "../kit/bits.tsx";
import { api } from "../lib/api.ts";
import { TalkFaces, talkNames } from "./talk-faces.tsx";
import { TalkInfo } from "./talk-info.tsx";

/** One exchange, whole: read it, write in it, or stop it. */
export function TalkView({
  workspaceId,
  talk,
  members,
}: {
  workspaceId: string;
  talk: AgentTalk;
  members: SidebarMember[];
}) {
  const { t } = useTranslation("rooms");
  const navigate = useNavigate();
  const stop = useMutation({
    mutationFn: (runId: string) =>
      api(`/api/runs/${encodeURIComponent(runId)}/cancel`, z.unknown(), {
        body: {},
      }),
  });
  const names = talkNames(talk, members);
  return (
    <Conversation
      group
      workspaceId={workspaceId}
      threadId={talk.threadId}
      title={names}
      members={members}
      head={
        <header className="m-hd m-plain">
          <IconButton
            name="back"
            label={t("talks.back")}
            onClick={() =>
              void navigate({
                to: "/w/$workspaceId/agent-talks",
                params: { workspaceId },
              })
            }
          />
          <TalkFaces talk={talk} members={members} size={34} />
          <h1 className="m-who">{names}</h1>
        </header>
      }
      aside={(state) => (
        <TalkInfo
          talk={talk}
          state={state}
          onStop={stop.mutate}
          error={stop.error}
        />
      )}
    />
  );
}
