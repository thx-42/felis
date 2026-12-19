import type { ReactNode } from "react";
import { ProjectsPage } from "../projects/projects-page.tsx";
import { NewSession } from "./new-session.tsx";
import { ProjectChat } from "./project-chat.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import { SessionView } from "./session-view.tsx";
import type { CodeNav, Target } from "./target.ts";

/** The middle of the code space: all projects, one of them, a conversation
 * or a new session. */
export function CodeMain({
  workspaceId,
  target,
  nav,
  tools,
  onFold,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
  tools?: ReactNode | undefined;
  onFold?: (() => void) | undefined;
}) {
  if (target === undefined) return <ProjectsPage workspaceId={workspaceId} />;
  if (target.view === "overview") {
    return (
      <ProjectOverview
        key={target.project.id}
        workspaceId={workspaceId}
        project={target.project}
        nav={nav}
        tools={tools}
        onFold={onFold}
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
