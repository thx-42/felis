import type { ProjectSession } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { useCardIndex } from "../board/board-queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import { useProjectAgentRights } from "../projects/agent-queries.ts";
import { presentInProject } from "../projects/ide/project-present.ts";
import { SessionActions } from "./session-actions.tsx";
import { SessionMode } from "./session-mode.tsx";
import { SessionResponder } from "./session-responder.tsx";
import { useNextSession } from "./sessions-queries.ts";

/**
 * A session's conversation, the ordinary chat of its thread (D-172): « Ouvrir
 * comme conversation » leads to the same thread in the normal view (D-184).
 */
export function SessionView({
  workspaceId,
  session,
  onNext,
}: {
  workspaceId: string;
  session: ProjectSession;
  /** `/new` made another session with the same settings: show it. */
  onNext: (next: ProjectSession) => void;
}) {
  const next = useNextSession(workspaceId, session.projectId);
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === session.cardId,
  );
  const { t } = useTranslation("projects");
  const members = useSidebar(workspaceId).data?.members;
  const rights = useProjectAgentRights(workspaceId, session.projectId).data;
  const agentName =
    members?.find((member) => member.id === session.agentMemberId)
      ?.displayName ?? "";
  return (
    <section className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex min-h-11 flex-none flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-line px-4 py-1.5">
        <h2 className="min-w-0 max-w-[40%] truncate font-semibold">
          {session.title}
        </h2>
        {session.branch === null ? null : (
          <span className="chip mono h-6 text-[11.5px]">{session.branch}</span>
        )}
        {card === undefined ? null : (
          <Link
            to="/w/$workspaceId/tasks"
            params={{ workspaceId }}
            className="chip h-6 text-[12px]"
            title={t("code.card.linked")}
          >
            #{card.title}
          </Link>
        )}
        <SessionMode workspaceId={workspaceId} session={session} />
        <span className="flex-1" />
        <SessionActions workspaceId={workspaceId} session={session} />
        <Link
          to="/w/$workspaceId/t/$threadId"
          params={{ workspaceId, threadId: session.threadId }}
          className="btn btn-ghost btn-sm"
        >
          {t("code.openAsChat")}
        </Link>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">
        {members === undefined ? null : (
          <Conversation
            headless
            composerTools={
              <SessionResponder
                key={session.id}
                workspaceId={workspaceId}
                session={session}
                agentName={agentName}
              />
            }
            onNewSession={async () => onNext(await next.mutateAsync(session))}
            workspaceId={workspaceId}
            threadId={session.threadId}
            title={session.title}
            members={members}
            present={presentInProject(members, rights)}
          />
        )}
      </div>
    </section>
  );
}
