import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { BrowserView } from "../projects/ide/browser-panel.tsx";
import { ProjectOff } from "./project-off.tsx";
import { SessionDiff } from "./session-diff.tsx";
import { SessionEditor } from "./session-editor.tsx";
import { SessionTerminal } from "./session-terminal.tsx";

type Panel = "diff" | "preview" | "editor" | "terminal";
const panels: readonly Panel[] = ["diff", "preview", "editor", "terminal"];

/** The tabs of the right column; a phone has the review and the page only. */
function PanelTabs({
  shown,
  phone,
  review,
  onShow,
}: {
  shown: Panel;
  phone: boolean;
  /** The review tab needs a session. */
  review: boolean;
  onShow: (panel: Panel) => void;
}) {
  const { t } = useTranslation("projects");
  const offered = panels.filter(
    (p) =>
      (review || p !== "diff") && (!phone || p === "diff" || p === "preview"),
  );
  return (
    <div className="flex h-11 flex-none items-center gap-2 border-b border-line px-3">
      <div className="seg">
        {offered.map((panel) => (
          <button
            key={panel}
            type="button"
            aria-pressed={shown === panel}
            className={cn(shown === panel && "on")}
            onClick={() => onShow(panel)}
          >
            {t(`code.panels.${panel}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Which panel is shown, and which have been shown: those stay mounted. */
function usePanelState(first: Panel) {
  const [shown, setShown] = useState<Panel>(first);
  const [seen, setSeen] = useState<Set<Panel>>(new Set([first]));
  const show = (panel: Panel) => {
    setShown(panel);
    if (!seen.has(panel)) setSeen(new Set([...seen, panel]));
  };
  return { shown, seen, show };
}

/**
 * What sits beside a session: the project's page (pointable) and its
 * terminal. Each mounts on its first showing and then stays, so the page
 * and the shell keep their state while the other is shown.
 */
export function SessionPanels({
  workspaceId,
  projectId,
  session,
  running,
  phone = false,
  onElement,
}: {
  workspaceId: string;
  projectId: string;
  /** Absent on the project's own conversation: nothing to review there. */
  session: ProjectSession | undefined;
  running: boolean;
  /** On a phone: the review and the page only, no editor or terminal. */
  phone?: boolean;
  onElement: (text: string, label: string) => void;
}) {
  const { shown, seen, show } = usePanelState(
    session === undefined ? "preview" : "diff",
  );
  return (
    <aside className="flex h-full min-h-0 flex-col bg-panel">
      <PanelTabs
        shown={shown}
        phone={phone}
        review={session !== undefined}
        onShow={show}
      />
      {session === undefined ? null : (
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            shown !== "diff" && "hidden",
          )}
        >
          <SessionDiff
            workspaceId={workspaceId}
            session={session}
            active={shown === "diff"}
          />
        </div>
      )}
      {shown === "diff" ? null : running ? (
        <div className="relative min-h-0 flex-1">
          {seen.has("preview") ? (
            <div
              className={cn(
                "absolute inset-0 flex flex-col",
                shown !== "preview" && "hidden",
              )}
            >
              <BrowserView
                workspaceId={workspaceId}
                projectId={projectId}
                onElement={onElement}
              />
            </div>
          ) : null}
          {seen.has("editor") ? (
            <div
              className={cn("absolute inset-0", shown !== "editor" && "hidden")}
            >
              <SessionEditor
                workspaceId={workspaceId}
                projectId={projectId}
                folder={session?.path ?? "/workspace"}
              />
            </div>
          ) : null}
          {seen.has("terminal") ? (
            <div
              className={cn(
                "absolute inset-0",
                shown !== "terminal" && "hidden",
              )}
            >
              <SessionTerminal
                workspaceId={workspaceId}
                projectId={projectId}
                visible={shown === "terminal"}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <ProjectOff workspaceId={workspaceId} projectId={projectId} />
      )}
    </aside>
  );
}
