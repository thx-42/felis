import type { ProjectSession } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useProjects } from "../projects/queries.ts";
import { CodeFrame } from "./code-frame.tsx";
import { CodeHome } from "./code-home.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import type { CodeNav, Starter, Target } from "./target.ts";

type Search = {
  project?: string;
  session?: string;
  view?: "chat" | "new";
  card?: string;
  starter?: Starter | undefined;
};

/** The project asked for, and what of it. */
function useTarget(workspaceId: string, search: Search): Target | undefined {
  const projects = useProjects(workspaceId).data?.projects;
  const sessions = useProjectSessions(workspaceId, search.project ?? "").data;
  const project = projects?.find((entry) => entry.id === search.project);
  if (project === undefined) return undefined;
  const session = sessions?.find((entry) => entry.id === search.session);
  if (session) return { view: "session", project, session };
  if (search.view === "new") {
    const card = search.card === undefined ? {} : { cardId: search.card };
    return {
      view: "new",
      project,
      session: undefined,
      ...card,
      starter: search.starter,
    };
  }
  if (search.view === "chat") {
    return { view: "chat", project, session: undefined };
  }
  return { view: "overview", project, session: undefined };
}

/** Every move inside the code space is an address, so « back » works. */
function useCodeNav(workspaceId: string): CodeNav {
  const navigate = useNavigate();
  const go = (search: Search) =>
    void navigate({
      to: "/w/$workspaceId/code",
      params: { workspaceId },
      search,
    });
  return {
    onOpen: (next: ProjectSession) =>
      go({ project: next.projectId, session: next.id }),
    onProject: (project) => go({ project: project.id }),
    onChat: (project) => go({ project: project.id, view: "chat" }),
    onNew: (project, cardId, starter) =>
      go({
        project: project.id,
        view: "new",
        starter,
        ...(cardId === undefined ? {} : { card: cardId }),
      }),
  };
}

/**
 * The code mode (R1): the projects and a composer on its page; once one is
 * opened, the atelier with conversations, thread, panels and pane grid (D-222).
 */
export function CodeSpace({
  workspaceId,
  projectId,
  sessionId,
  view,
  cardId,
  starter,
}: {
  workspaceId: string;
  projectId: string | undefined;
  sessionId: string | undefined;
  view: "chat" | "new" | undefined;
  cardId: string | undefined;
  starter?: Starter | undefined;
}) {
  const target = useTarget(workspaceId, {
    starter,
    ...(projectId === undefined ? {} : { project: projectId }),
    ...(sessionId === undefined ? {} : { session: sessionId }),
    ...(view === undefined ? {} : { view }),
    ...(cardId === undefined ? {} : { card: cardId }),
  });
  const nav = useCodeNav(workspaceId);
  if (target === undefined) {
    return <CodeHome workspaceId={workspaceId} nav={nav} />;
  }
  return (
    <CodeFrame
      key={target.project.id}
      workspaceId={workspaceId}
      target={target}
      nav={nav}
    />
  );
}
