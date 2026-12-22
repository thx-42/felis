import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from "react-resizable-panels";
import { useProjects } from "../projects/queries.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { CodeMain } from "./code-main.tsx";
import { separatorClass } from "./columns.ts";
import { PhoneCode } from "./phone-code.tsx";
import { SessionInbox } from "./session-inbox.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import {
  type CodeNav,
  type CodeSearch,
  type Target,
  targetOf,
} from "./target.ts";
import { useWide } from "./use-wide.ts";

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
  const go = (search: CodeSearch) =>
    void navigate({
      to: "/w/$workspaceId/code",
      params: { workspaceId },
      search,
    });
  return {
    onHome: () => go({}),
    onProjects: () => go({ view: "projects" }),
    onOpen: (next) => go({ project: next.projectId, session: next.id }),
    onProject: (project) => go({ project: project.id }),
    onChat: (project) => go({ project: project.id, view: "chat" }),
    onNew: (project, card, starter) =>
      go({ project: project.id, view: "new", card, starter }),
  };
}

/** The list on the left, folded at will, and what is open beside it. */
function WideCode({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const inbox = usePanelRef();
  useFoldShortcut(inbox);
  const saved = useDefaultLayout({
    id: "felis-code-space",
    panelIds: ["inbox", "session"],
    storage: localStorage,
  });
  return (
    <Group
      orientation="horizontal"
      defaultLayout={saved.defaultLayout}
      onLayoutChanged={saved.onLayoutChanged}
      className="min-h-0 flex-1"
    >
      <Panel
        id="inbox"
        panelRef={inbox}
        defaultSize="20"
        minSize="14"
        maxSize="35"
        collapsible
        collapsedSize="0"
      >
        <SessionInbox workspaceId={workspaceId} target={target} nav={nav} />
      </Panel>
      <Separator className={separatorClass} />
      <Panel id="session" minSize="50">
        <CodeMain
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          lead={
            <button
              type="button"
              className="icon-btn"
              aria-label={t("code.foldInbox")}
              title={t("code.foldInbox")}
              onClick={() => toggle(inbox)}
            >
              <LineIcon d="M4 5h16v14H4zM9.5 5v14" />
            </button>
          }
        />
      </Panel>
    </Group>
  );
}

/**
 * The code mode (R1): the conversations on the left; in the middle a blank
 * request, a project, or a conversation beside what it makes (slice 33). It
 * takes the place of the workspace's column (D-218).
 */
export function CodeSpace({
  workspaceId,
  search,
}: {
  workspaceId: string;
  search: CodeSearch;
}) {
  const projects = useProjects(workspaceId).data?.projects;
  const sessions = useProjectSessions(workspaceId, search.project ?? "").data;
  const target = targetOf(search, projects, sessions);
  const nav = useCodeNav(workspaceId);
  const Layout = useWide() ? WideCode : PhoneCode;
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg text-ink">
      <Layout workspaceId={workspaceId} target={target} nav={nav} />
    </div>
  );
}
