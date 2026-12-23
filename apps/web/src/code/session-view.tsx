import type { ProjectSession } from "@felis/shared";
import { useSidebar } from "../app-views/queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import { useProjectAgentRights } from "../projects/agent-queries.ts";
import { presentInProject } from "../projects/ide/project-present.ts";
import { SessionMode } from "./session-mode.tsx";
import { SessionResponder } from "./session-responder.tsx";
import { useNextSession } from "./sessions-queries.ts";

/**
 * A session's conversation, the ordinary chat of its thread (D-172): « Ouvrir
 * comme conversation » leads to the same thread in the normal view (D-184).
 * Its title and actions sit in the atelier's top bar.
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
  const members = useSidebar(workspaceId).data?.members ?? [];
  const rights = useProjectAgentRights(workspaceId, session.projectId).data;
  const agentName =
    members.find((member) => member.id === session.agentMemberId)
      ?.displayName ?? "";
  return (
    <div className="m-code-chat">
      <Conversation
        headless
        composerTools={
          <span className="m-flx m-code-ctools">
            <SessionMode workspaceId={workspaceId} session={session} />
            <SessionResponder
              key={session.id}
              workspaceId={workspaceId}
              session={session}
              agentName={agentName}
            />
          </span>
        }
        onNewSession={async () => onNext(await next.mutateAsync(session))}
        workspaceId={workspaceId}
        threadId={session.threadId}
        title={session.title}
        members={members}
        present={presentInProject(members, rights)}
      />
    </div>
  );
}
