import type { Project, ProjectSession } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { useCardIndex } from "../board/board-queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import {
  useProjectAgentRights,
  useProjectThread,
} from "../projects/agent-queries.ts";
import { presentInProject } from "../projects/ide/project-present.ts";
import { errorText } from "../settings/errors.ts";
import { SessionActions } from "./session-actions.tsx";
import { SessionMode } from "./session-mode.tsx";
import { SessionResponder } from "./session-responder.tsx";
import { useNextSession } from "./sessions-queries.ts";
import type { CodeNav } from "./target.ts";
import { useAwake } from "./use-awake.ts";
import { WakingLine } from "./waking-line.tsx";
import { WorkSplit } from "./work-split.tsx";

type WorkProps = {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  lead: ReactNode;
  phone: boolean;
};

/** Where one is: the project, which opens its page, then the conversation. */
function WorkHeader({
  project,
  title,
  nav,
  lead,
  children,
}: {
  project: Project;
  title: string;
  nav: CodeNav;
  lead: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex min-h-12 flex-none items-center gap-1.5 border-line border-b px-2">
      {lead}
      <button
        type="button"
        onClick={() => nav.onProject(project)}
        className="t3 min-h-8 max-w-[40%] flex-none truncate rounded-md px-1 text-sm hover:text-ink max-md:hidden"
      >
        {project.name}
      </button>
      <span aria-hidden="true" className="t3 text-sm max-md:hidden">
        /
      </span>
      <h1 className="min-w-0 flex-1 truncate font-semibold text-sm">{title}</h1>
      {children}
    </header>
  );
}

/** What is seldom needed of a conversation: its branch, its card, its thread. */
function WorkMenu({
  workspaceId,
  session,
}: {
  workspaceId: string;
  session: ProjectSession;
}) {
  const { t } = useTranslation("projects");
  const navigate = useNavigate();
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === session.cardId,
  );
  const { branch } = session;
  return (
    <ButtonMenu
      label={t("code.work.more")}
      className="icon-btn"
      entries={[
        ...(branch === null
          ? []
          : [
              {
                label: t("code.work.copyBranch"),
                hint: branch,
                onSelect: () => void navigator.clipboard.writeText(branch),
              },
            ]),
        ...(card === undefined
          ? []
          : [
              {
                label: t("code.work.openCard"),
                hint: card.title,
                onSelect: () =>
                  void navigate({
                    to: "/w/$workspaceId/tasks",
                    params: { workspaceId },
                  }),
              },
            ]),
        {
          label: t("code.openAsChat"),
          onSelect: () =>
            void navigate({
              to: "/w/$workspaceId/t/$threadId",
              params: { workspaceId, threadId: session.threadId },
            }),
        },
      ]}
    >
      <span aria-hidden="true">⋯</span>
    </ButtonMenu>
  );
}

/** A thread of the project: sending in it turns the project on first. */
function ProjectConversation({
  workspaceId,
  project,
  threadId,
  title,
  to = title,
  awaken,
  tools,
  onNewSession,
}: {
  workspaceId: string;
  project: Project;
  threadId: string;
  title: string;
  /** Whom the field writes to, when the title names the subject. */
  to?: string;
  /** Off for a finished session, which no longer works in the project. */
  awaken: boolean;
  tools?: ReactNode;
  onNewSession?: () => Promise<void>;
}) {
  const members = useSidebar(workspaceId).data?.members;
  const rights = useProjectAgentRights(workspaceId, project.id).data;
  const { waking, wake } = useAwake(workspaceId);
  if (members === undefined) return null;
  return (
    <>
      <Conversation
        headless
        composerTools={tools}
        {...(onNewSession && { onNewSession })}
        beforeSend={awaken ? () => wake(project) : undefined}
        workspaceId={workspaceId}
        threadId={threadId}
        title={title}
        to={to}
        members={members}
        present={presentInProject(members, rights)}
      />
      {waking ? (
        <div className="flex-none px-4 pb-3">
          <WakingLine project={project} />
        </div>
      ) : null}
    </>
  );
}

/** A session: its conversation (D-172) beside what it makes. */
export function SessionWork({
  session,
  ...props
}: WorkProps & { session: ProjectSession }) {
  const { workspaceId, project, nav, phone } = props;
  const next = useNextSession(workspaceId, project.id);
  const members = useSidebar(workspaceId).data?.members;
  const agentName =
    members?.find((member) => member.id === session.agentMemberId)
      ?.displayName ?? "";
  return (
    <section className="flex h-full min-h-0 flex-1 flex-col bg-bg">
      <WorkHeader {...props} title={session.title}>
        {phone ? null : (
          <SessionActions workspaceId={workspaceId} session={session} />
        )}
        <WorkMenu workspaceId={workspaceId} session={session} />
      </WorkHeader>
      <WorkSplit
        workspaceId={workspaceId}
        project={project}
        session={session}
        phone={phone}
        chat={
          <ProjectConversation
            workspaceId={workspaceId}
            project={project}
            threadId={session.threadId}
            title={session.title}
            {...(agentName !== "" && { to: agentName })}
            awaken={session.state === "active"}
            tools={
              <>
                <SessionResponder
                  workspaceId={workspaceId}
                  session={session}
                  agentName={agentName}
                />
                <SessionMode workspaceId={workspaceId} session={session} />
              </>
            }
            onNewSession={async () =>
              nav.onOpen(await next.mutateAsync(session))
            }
          />
        }
      />
    </section>
  );
}

/**
 * The project's own conversation (D-160): where a notification or a link to
 * the project leads. The agents without a right on it are left out of @.
 */
export function ProjectWork(props: WorkProps) {
  const { t } = useTranslation("projects");
  const { workspaceId, project, phone } = props;
  const thread = useProjectThread(workspaceId, project.id);
  return (
    <section className="flex h-full min-h-0 flex-1 flex-col bg-bg">
      <WorkHeader {...props} title={t("code.projectChat")} />
      {thread.isError ? (
        <p role="alert" className="p-4 text-danger text-sm">
          {errorText(thread.error)}
        </p>
      ) : null}
      {thread.data === undefined ? null : (
        <WorkSplit
          workspaceId={workspaceId}
          project={project}
          session={undefined}
          phone={phone}
          chat={
            <ProjectConversation
              workspaceId={workspaceId}
              project={project}
              threadId={thread.data.threadId}
              title={project.name}
              awaken={project.state !== "archived"}
            />
          }
        />
      )}
    </section>
  );
}
