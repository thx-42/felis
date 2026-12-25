import { type SidebarMember, z } from "@felis/shared";
import { Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArtifactPanel } from "../artifacts/artifact-panel.tsx";
import { Conversation } from "../chat/conversation.tsx";
import type { ThreadRights } from "../chat/message-actions.tsx";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { useDesktop } from "../kit/device.ts";
import { hueFor } from "../kit/hash-hue.ts";
import type { LibraryScope } from "../library/queries.ts";
import { useSessions } from "../sessions/queries.ts";
import { SessionRecap } from "../sessions/session-recap.tsx";
import { participants, presentIn, roomRights } from "./present.ts";
import { useThreadProject } from "./queries.ts";
import { useTemporaryThread } from "./temporary.ts";
import { BackLink } from "./thread-head.tsx";
import { Top, useHeading, useThreadPlace } from "./thread-top.tsx";

type ScreenAgent = { id: string; name: string };

/** A personal agent's private conversation reads its own library. */
function noteScopeOf(
  agent: { id: string; personal?: boolean | undefined } | undefined,
  workspaceId: string,
): LibraryScope {
  return agent?.personal ? { kind: "agent", id: agent.id } : workspaceId;
}

/**
 * `screen`: the agent whose screen opens with the thread; `artifact`: the
 * artifact open beside it.
 */
export const threadSearchSchema = z.object({
  screen: z.string().optional().catch(undefined),
  artifact: z.string().optional().catch(undefined),
  /** The artifact over the whole screen, at an address of its own. */
  full: z.boolean().optional().catch(undefined),
  /** A version of it opened from a version link, the latest otherwise. */
  version: z.number().int().positive().optional().catch(undefined),
});

/** In a private thread, its agent; in a room, every agent of the workspace. */
function screenAgents(
  dmAgent: ScreenAgent | undefined,
  members: readonly SidebarMember[],
): ScreenAgent[] {
  if (dmAgent !== undefined) return [{ id: dmAgent.id, name: dmAgent.name }];
  return members.flatMap((member) =>
    member.kind === "agent" && member.agentId
      ? [{ id: member.agentId, name: member.displayName }]
      : [],
  );
}

/** A conversation, with the screen asked for from an agent's menu beside it. */
function AgentConversation({
  agents,
  screen,
  artifact,
  full,
  version,
  ...props
}: {
  agents: ScreenAgent[];
  screen: string | undefined;
  artifact: string | undefined;
  full: boolean;
  version: number | undefined;
  workspaceId: string;
  threadId: string;
  title: string;
  to: string;
  members: SidebarMember[];
  present: SidebarMember[];
  rights: ThreadRights | undefined;
  temporary: boolean;
  responder: SidebarMember | undefined;
  lead?: ReactNode;
  head: ReactNode;
  tint: number;
  group: boolean;
  noteScope?: LibraryScope | undefined;
}) {
  const navigate = useNavigate();
  const open = agents.find((agent) => agent.id === screen);
  const close = () =>
    void navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId: props.workspaceId, threadId: props.threadId },
      search: {},
    });
  return (
    <>
      <Conversation
        {...props}
        {...(open === undefined
          ? {}
          : {
              aside: () => <ScreenPanel agentId={open.id} onClose={close} />,
            })}
      />
      {artifact === undefined ? null : (
        // Over the conversation, which keeps its place: its own is beside it.
        <ArtifactPanel
          key={artifact}
          artifactId={artifact}
          initialVersion={version}
          workspaceId={props.workspaceId}
          full={full}
          onFull={() =>
            void navigate({
              to: "/w/$workspaceId/t/$threadId",
              params: {
                workspaceId: props.workspaceId,
                threadId: props.threadId,
              },
              search: {
                artifact,
                ...(version === undefined ? {} : { version }),
                ...(full ? {} : { full: true }),
              },
            })
          }
          onClose={close}
        />
      )}
    </>
  );
}

/**
 * A thread outside the sidebar: a project's conversation opens in the code
 * space (D-160, D-185), an artifact's with the artifact (D-241, D-245); any
 * other is not found.
 */
function ThreadElsewhere({
  workspaceId,
  threadId,
}: {
  workspaceId: string;
  threadId: string;
}) {
  const { t } = useTranslation("rooms");
  const owner = useThreadProject(threadId);
  const { artifact } = useSearch({ strict: false });
  const projectId = owner.data?.projectId;
  if (projectId) {
    return (
      <Navigate
        to="/w/$workspaceId/code"
        params={{ workspaceId }}
        search={{ project: projectId, view: "chat" }}
        replace
      />
    );
  }
  const own = owner.data?.artifact;
  if (own?.birthThreadId) {
    return (
      <Navigate
        to="/w/$workspaceId/t/$threadId"
        params={{ workspaceId, threadId: own.birthThreadId }}
        search={{ artifact: own.id }}
        replace
      />
    );
  }
  if (owner.data?.workflowId) {
    return (
      <Navigate
        to="/w/$workspaceId/workflows"
        params={{ workspaceId }}
        search={{ id: owner.data.workflowId }}
        replace
      />
    );
  }
  if (owner.data?.forArtifact) {
    return (
      <Navigate
        to="/w/$workspaceId/artifacts/$threadId"
        params={{ workspaceId, threadId }}
        search={artifact === undefined ? {} : { artifact }}
        replace
      />
    );
  }
  if (owner.isPending) {
    return (
      <p className="px-[13px] py-[34px] text-center text-sm text-ink-2">
        {t("thread.loading")}
      </p>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[13px] p-[21px] text-center">
      <p className="text-sm text-ink-2">{t("thread.notFound")}</p>
      <Link
        to="/w/$workspaceId"
        params={{ workspaceId }}
        className="text-sm font-semibold text-accent"
      >
        {t("thread.backToRooms")}
      </Link>
    </div>
  );
}

/** While the thread loads: already the way back, where the header will be. */
function ThreadLoading({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  return (
    <div className="m-scr">
      <header className="m-hd">
        {desktop ? null : <BackLink workspaceId={workspaceId} dm={false} />}
        <span className="m-who">{t("thread.loading")}</span>
      </header>
    </div>
  );
}

export function ThreadView({
  workspaceId,
  threadId,
}: {
  workspaceId: string;
  threadId: string;
}) {
  const found = useThreadPlace(workspaceId, threadId);
  const { data, loaded, room, thread, dm, dmAgent, dmThread } = found;
  const { screen, artifact, full, version } = useSearch({ strict: false });
  const temporary = Boolean(thread?.temporary ?? dmThread?.temporary);
  useTemporaryThread(workspaceId, threadId, temporary);
  const present = presentIn(room, data?.members ?? []);
  const { name } = useHeading(found, present);
  const people = participants(room, present, dm?.agentId);
  const channelId = dm?.channelId ?? room?.id;
  const input = { channelId, query: "", at: threadId };
  const sessions = useSessions(workspaceId, input).data?.sessions ?? [];
  const summary = sessions.find((one) => one.threadId === threadId)?.summary;

  if (loaded && room === undefined && dm === undefined)
    return <ThreadElsewhere workspaceId={workspaceId} threadId={threadId} />;
  if (!loaded || (room === undefined && dm === undefined))
    return <ThreadLoading workspaceId={workspaceId} />;

  const title = thread?.title ?? dmThread?.title ?? name;
  return (
    <AgentConversation
      key={threadId}
      head={
        <Top {...{ workspaceId, threadId, found, present, title, sessions }} />
      }
      tint={room ? hueFor(room.id) : (dmAgent?.appearance.hue ?? 270)}
      group={room !== undefined}
      screen={screen}
      artifact={artifact}
      full={full === true}
      version={version}
      agents={screenAgents(dmAgent, present)}
      {...people}
      rights={roomRights(room)}
      temporary={temporary}
      workspaceId={workspaceId}
      threadId={threadId}
      title={title}
      noteScope={noteScopeOf(dmAgent, workspaceId)}
      to={name}
      {...(summary ? { lead: <SessionRecap summary={summary} /> } : {})}
      members={data?.members ?? []}
    />
  );
}
