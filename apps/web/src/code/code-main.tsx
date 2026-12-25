import { CodeHome } from "./code-home.tsx";
import { NewSession } from "./new-session.tsx";
import { ProjectChat } from "./project-chat.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import { SessionView } from "./session-view.tsx";
import type { CodeNav, Target } from "./target.ts";

/** What a chat pane shows: the whole code space, a project, a conversation or a new one. */
export function CodeMain({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
}) {
  if (target === undefined)
    return <CodeHome workspaceId={workspaceId} nav={nav} />;
  if (target.view === "overview") {
    return (
      <ProjectOverview
        key={target.project.id}
        workspaceId={workspaceId}
        project={target.project}
        nav={nav}
      />
    );
  }
  if (target.view === "new") {
    return (
      <NewSession
        key={`${target.project.id}:${target.cardId ?? target.starter ?? ""}`}
        workspaceId={workspaceId}
        project={target.project}
        cardId={target.cardId}
        starter={target.starter}
        onCreated={nav.onOpen}
      />
    );
  }
  if (target.view === "chat") {
    return <ProjectChat workspaceId={workspaceId} project={target.project} />;
  }
  return (
    <SessionView
      workspaceId={workspaceId}
      session={target.session}
      onNext={nav.onOpen}
    />
  );
}
