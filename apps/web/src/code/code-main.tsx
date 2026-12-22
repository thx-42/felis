import type { ReactNode } from "react";
import { ProjectsPage } from "../projects/projects-page.tsx";
import { CodeHome } from "./code-home.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import type { CodeNav, Target } from "./target.ts";
import { ProjectWork, SessionWork } from "./work-view.tsx";

/** The middle of the code space: a blank request, the projects, one of them, or
 * a conversation beside what it makes. */
export function CodeMain({
  workspaceId,
  target,
  nav,
  lead,
  phone = false,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
  /** At the start of the header: folds the list, or goes back to it. */
  lead: ReactNode;
  phone?: boolean;
}) {
  if (target === undefined) return null;
  const shared = { workspaceId, nav, lead };
  switch (target.view) {
    case "projects":
      return (
        <div className="flex h-full min-h-0 flex-col">
          <header className="flex h-12 flex-none items-center px-2">
            {lead}
          </header>
          <ProjectsPage workspaceId={workspaceId} />
        </div>
      );
    case "home":
      return (
        <CodeHome
          key={`${target.project?.id ?? ""}:${target.cardId ?? ""}:${target.starter ?? ""}`}
          {...shared}
          asked={target.project}
          cardId={target.cardId}
          starter={target.starter}
        />
      );
    case "overview":
      return (
        <ProjectOverview
          key={target.project.id}
          {...shared}
          project={target.project}
        />
      );
    case "chat":
      return (
        <ProjectWork
          key={target.project.id}
          {...shared}
          project={target.project}
          phone={phone}
        />
      );
    case "session":
      return (
        <SessionWork
          key={target.session.id}
          {...shared}
          project={target.project}
          session={target.session}
          phone={phone}
        />
      );
  }
}
