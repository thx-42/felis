import { type SidebarMember, z } from "@felis/shared";
import { Link, Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { ArtifactPanel } from "../artifacts/artifact-panel.tsx";
import { Conversation } from "../chat/conversation.tsx";
import type { ThreadRights } from "../chat/message-actions.tsx";
import { ScreenPanel } from "../computer/screen-panel.tsx";
import { useDms } from "../dms/queries.ts";
import type { LibraryScope } from "../library/queries.ts";
import { useSessions } from "../sessions/queries.ts";
import { SessionRecap } from "../sessions/session-actions.tsx";
import { participants, presentIn, roomOf, roomRights } from "./present.ts";
import { useSidebar, useThreadProject } from "./queries.ts";
import { useTemporaryThread } from "./temporary.ts";
import { ThreadActions } from "./thread-actions.tsx";
import { BackLink, heading } from "./thread-heading.tsx";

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
  ...props
}: {
  agents: ScreenAgent[];
  screen: string | undefined;
  artifact: string | undefined;
  full: boolean;
  workspaceId: string;
  threadId: string;
  title: string;
  to: string;
  subtitle: string;
  members: SidebarMember[];
  present: SidebarMember[];
  rights: ThreadRights | undefined;
  temporary: boolean;
  responder: SidebarMember | undefined;
  lead?: ReactNode;
  back: ReactNode;
  actions?: ReactNode;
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
          workspaceId={props.workspaceId}
          full={full}
          onFull={() =>
            void navigate({
              to: "/w/$workspaceId/t/$threadId",
              params: {
                workspaceId: props.workspaceId,
                threadId: props.threadId,
              },
              search: { artifact, ...(full ? {} : { full: true }) },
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
      <p className="px-4 py-8 text-center text-sm text-ink-2">
        {t("thread.loading")}
      </p>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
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

/** What the open session came to, once someone asked. */
function useSummaryOf(
  workspaceId: string,
  channelId: string | undefined,
  threadId: string,
) {
  const input = { channelId, query: "", at: threadId };
  const sessions = useSessions(workspaceId, input).data?.sessions;
  return sessions?.find((entry) => entry.threadId === threadId)?.summary;
}

/** While the thread loads: already the way back, where the header will be. */
function ThreadLoading({ back }: { back: ReactNode }) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex h-14 items-center gap-1 px-2 text-sm text-ink-2">
      {back}
      {t("thread.loading")}
    </div>
  );
}

/** The room or the private conversation a thread belongs to. */
function useThreadPlace(workspaceId: string, threadId: string) {
  const { data } = useSidebar(workspaceId);
  const dms = useDms();
  const agents = useAgents();
  const room = roomOf(data, threadId);
  const thread = room?.threads.find((entry) => entry.id === threadId);
  const dm = dms.data?.dms.find((entry) =>
    entry.threads.some((candidate) => candidate.id === threadId),
  );
  const dmAgent = agents.data?.agents.find(
    (candidate) => candidate.id === dm?.agentId,
  );
  const dmThread = dm?.threads.find((entry) => entry.id === threadId);
  const loaded = data !== undefined && dms.data !== undefined;
  return { data, loaded, room, thread, dm, dmAgent, dmThread };
}

export function ThreadView({
  workspaceId,
  threadId,
}: {
  workspaceId: string;
  threadId: string;
}) {
  const { t } = useTranslation("rooms");
  const { data, loaded, room, thread, dm, dmAgent, dmThread } = useThreadPlace(
    workspaceId,
    threadId,
  );
  const { title, subtitle } = heading(room, thread, dmAgent?.name, dmThread);
  const { screen, artifact, full } = useSearch({ strict: false });
  const temporary = Boolean(thread?.temporary ?? dmThread?.temporary);
  useTemporaryThread(workspaceId, threadId, temporary);
  const present = presentIn(room, data?.members ?? []);
  const people = participants(room, present, dm?.agentId);
  const channelId = dm?.channelId ?? room?.id;
  const summary = useSummaryOf(workspaceId, channelId, threadId);

  if (loaded && room === undefined && dm === undefined)
    return <ThreadElsewhere workspaceId={workspaceId} threadId={threadId} />;

  const to = room ? `# ${room.name ?? t("unnamed")}` : (dmAgent?.name ?? title);
  const back = <BackLink workspaceId={workspaceId} dm={dm !== undefined} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {loaded === false || (room === undefined && dm === undefined) ? (
        <ThreadLoading back={back} />
      ) : (
        <AgentConversation
          key={threadId}
          back={back}
          screen={screen}
          artifact={artifact}
          full={full === true}
          subtitle={subtitle}
          agents={screenAgents(dmAgent, present)}
          {...people}
          rights={roomRights(room)}
          temporary={temporary}
          workspaceId={workspaceId}
          threadId={threadId}
          title={title}
          noteScope={noteScopeOf(dmAgent, workspaceId)}
          to={to}
          {...(summary ? { lead: <SessionRecap summary={summary} /> } : {})}
          members={data?.members ?? []}
          actions={
            <ThreadActions
              workspaceId={workspaceId}
              threadId={threadId}
              channelId={channelId}
              name={to}
              agent={dm ? people.responder : undefined}
              members={room === undefined ? undefined : present}
              sessions={!temporary && room?.mayWrite !== false}
            />
          }
        />
      )}
    </div>
  );
}
