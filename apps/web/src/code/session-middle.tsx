import type { ProjectSession } from "@felis/shared";
import { NewSession } from "./new-session.tsx";
import { ProjectChat } from "./project-chat.tsx";
import { SessionView } from "./session-view.tsx";
import type { CodeNav, Target } from "./target.ts";

/** The middle column of the atelier: a session, a new one, or the project's chat. */
export function SessionMiddle({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
}) {
  if (target.view === "session") {
    return (
      <SessionView
        key={target.session.id}
        workspaceId={workspaceId}
        session={target.session}
        onNext={nav.onOpen}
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
  return <ProjectChat workspaceId={workspaceId} project={target.project} />;
}

/** The session a target carries, when it is one. */
export function sessionOf(target: Target): ProjectSession | undefined {
  return target.view === "session" ? target.session : undefined;
}
