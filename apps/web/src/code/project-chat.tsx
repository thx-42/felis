import type { Project } from "@felis/shared";
import { useSidebar } from "../app-views/queries.ts";
import { Conversation } from "../chat/conversation.tsx";
import {
  useProjectAgentRights,
  useProjectThread,
} from "../projects/agent-queries.ts";
import { presentInProject } from "../projects/ide/project-present.ts";
import { errorText } from "../settings/errors.ts";

/**
 * The project's own conversation (D-160): where a notification or a link to
 * the project leads, beside the page, editor and terminal of its repository.
 * The agents without a right on the project are left out of the @ menu.
 */
export function ProjectChat({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const thread = useProjectThread(workspaceId, project.id);
  const members = useSidebar(workspaceId).data?.members;
  const rights = useProjectAgentRights(workspaceId, project.id).data;
  if (thread.isError) {
    return (
      <p role="alert" className="m-err">
        {errorText(thread.error)}
      </p>
    );
  }
  if (thread.data === undefined || members === undefined) return null;
  return (
    <div className="m-code-chat">
      <Conversation
        headless
        workspaceId={workspaceId}
        threadId={thread.data.threadId}
        title={project.name}
        members={members}
        present={presentInProject(members, rights)}
      />
    </div>
  );
}
