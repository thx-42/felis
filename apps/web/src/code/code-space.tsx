import type { ProjectSession } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { usePanelRef } from "react-resizable-panels";
import { useProjects } from "../projects/queries.ts";
import { CodeBar } from "./code-bar.tsx";
import { CodePanels } from "./code-panels.tsx";
import type { PaneKind } from "./layout/pane-tree.ts";
import { ToolButtons } from "./layout/tool-buttons.tsx";
import { usePaneLayout } from "./layout/use-pane-layout.ts";
import { PhoneCode } from "./phone-code.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import type { CodeNav, Starter, Target } from "./target.ts";
import { useWide } from "./use-wide.ts";

type Search = {
  project?: string;
  session?: string;
  view?: "chat" | "new" | "projects";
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

/** Folds or unfolds a panel; a collapsed one comes back at its last size. */
function toggle(panel: ReturnType<typeof usePanelRef>): void {
  const handle = panel.current;
  if (handle === null) return;
  if (handle.isCollapsed()) handle.expand();
  else handle.collapse();
}

/** Ctrl or Cmd + B folds the conversations (VS Code's own shortcut). */
function useFoldShortcut(inbox: ReturnType<typeof usePanelRef>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "b"
      ) {
        return;
      }
      event.preventDefault();
      toggle(inbox);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inbox]);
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
    onHome: () => go({}),
    onProjects: () => go({ view: "projects" }),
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

/** The bar and the columns of one project; its panes are its own, so a new key resets them. */
function CodeFrame({
  workspaceId,
  projectId,
  target,
  nav,
}: {
  workspaceId: string;
  projectId: string | undefined;
  target: Target | undefined;
  nav: CodeNav;
}) {
  const inboxPanel = usePanelRef();
  const wide = useWide();
  const layout = usePaneLayout(projectId);
  useFoldShortcut(inboxPanel);
  const project = target?.project;
  const overview = target?.view === "overview";
  const openTool = (kind: PaneKind) => {
    // From the project's page there is no pane yet: go to its conversation first.
    if (project !== undefined && target?.view === "overview")
      nav.onChat(project);
    layout.tool(kind);
  };
  const tools =
    project === undefined || !wide ? undefined : (
      <ToolButtons tree={layout.tree} onTool={openTool} />
    );
  const onFold = () => toggle(inboxPanel);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg text-ink">
      {overview ? null : (
        <CodeBar
          workspaceId={workspaceId}
          folds={wide}
          onFoldInbox={onFold}
          tools={tools ?? null}
        />
      )}
      {wide ? (
        <CodePanels
          workspaceId={workspaceId}
          target={target}
          inboxPanel={inboxPanel}
          layout={layout}
          nav={nav}
          tools={overview ? tools : undefined}
          onFold={overview ? onFold : undefined}
        />
      ) : (
        <PhoneCode workspaceId={workspaceId} target={target} nav={nav} />
      )}
    </div>
  );
}

/**
 * The code mode (R1): the projects and their conversations on the left; in
 * the middle all of them, one project's figures, or panes of conversation,
 * page, editor, terminal and machine (D-222). It takes the place of the
 * workspace's column (D-218).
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
  view: "chat" | "new" | "projects" | undefined;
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
  return (
    <CodeFrame
      key={projectId ?? "all"}
      workspaceId={workspaceId}
      projectId={projectId}
      target={target}
      nav={nav}
    />
  );
}
