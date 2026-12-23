import type { ProjectSession } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { BrowserView } from "../projects/ide/browser-panel.tsx";
import { ProjectOff } from "./project-off.tsx";
import { RacePanel } from "./race-panel.tsx";
import { clearRace, useRace } from "./race-store.ts";
import { SessionDiff } from "./session-diff.tsx";
import { SessionEditor } from "./session-editor.tsx";
import { SessionFiles } from "./session-files.tsx";
import { SessionGit } from "./session-git.tsx";
import { SessionTerminal } from "./session-terminal.tsx";

export type Panel =
  | "diff"
  | "preview"
  | "files"
  | "editor"
  | "terminal"
  | "git";
const panels: readonly Panel[] = [
  "diff",
  "preview",
  "files",
  "editor",
  "terminal",
  "git",
];

/** The tabs a session's side panel offers: changes, page, editor, terminal. */
export function offeredPanels(review: boolean): Panel[] {
  return panels.filter(
    (panel) => review || (panel !== "diff" && panel !== "git"),
  );
}

/** The tabs of the right panel: changes, page, VS Code, terminal. */
function PanelTabs({
  shown,
  review,
  tabs,
  onShow,
}: {
  shown: Panel;
  review: boolean;
  tabs: boolean;
  onShow: (panel: Panel) => void;
}) {
  const { t } = useTranslation("projects");
  if (!tabs) return null;
  return (
    <div className="m-ctb">
      <div className="m-sgm" role="tablist" aria-label={t("code.panels.label")}>
        {offeredPanels(review).map((panel) => (
          <button
            key={panel}
            type="button"
            role="tab"
            aria-selected={shown === panel}
            className={cn(shown === panel && "m-on")}
            onClick={() => onShow(panel)}
          >
            {t(`code.panels.${panel}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

function ReviewPanes({
  workspaceId,
  session,
  running,
  shown,
  seen,
}: {
  workspaceId: string;
  session: ProjectSession;
  running: boolean;
  shown: Panel;
  seen: ReadonlySet<Panel>;
}) {
  return (
    <>
      <div
        className={cn(
          "m-code-pane flex min-h-0 flex-1 flex-col",
          shown !== "diff" && "hidden",
        )}
      >
        <SessionDiff
          workspaceId={workspaceId}
          session={session}
          active={shown === "diff"}
        />
      </div>
      <div
        className={cn(
          "m-code-pane flex min-h-0 flex-1 flex-col",
          seen.has("git") && shown === "git" ? "" : "hidden",
        )}
      >
        {seen.has("git") ? (
          <SessionGit
            workspaceId={workspaceId}
            session={session}
            running={running}
          />
        ) : null}
      </div>
    </>
  );
}

function PaneBody({
  workspaceId,
  projectId,
  session,
  running,
  shown,
  seen,
  onElement,
}: {
  workspaceId: string;
  projectId: string;
  session: ProjectSession | undefined;
  running: boolean;
  shown: Panel;
  seen: ReadonlySet<Panel>;
  onElement: (text: string, label: string) => void;
}) {
  return (
    <div className="m-cpb">
      {session === undefined ? null : (
        <ReviewPanes
          workspaceId={workspaceId}
          session={session}
          running={running}
          shown={shown}
          seen={seen}
        />
      )}
      {shown === "diff" || shown === "git" ? null : running ? (
        <div className="relative min-h-0 flex-1">
          {seen.has("files") ? (
            <div
              className={cn(
                "m-code-pane absolute inset-0 flex min-h-0 flex-col",
                shown !== "files" && "hidden",
              )}
            >
              <SessionFiles
                workspaceId={workspaceId}
                projectId={projectId}
                session={session}
              />
            </div>
          ) : null}
          {seen.has("preview") ? (
            <div
              className={cn(
                "m-code-pane absolute inset-0 flex min-h-0 flex-col",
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
              className={cn(
                "m-code-pane absolute inset-0",
                shown !== "editor" && "hidden",
              )}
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
                "m-code-pane absolute inset-0",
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
    </div>
  );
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
  panel,
  onPanel,
  tabs = true,
  onOpen,
  onElement,
}: {
  workspaceId: string;
  projectId: string;
  /** Absent on the project's own conversation: nothing to review there. */
  session: ProjectSession | undefined;
  running: boolean;
  /** A controlled choice, from the phone's top tabs. */
  panel?: Panel | undefined;
  onPanel?: ((panel: Panel) => void) | undefined;
  tabs?: boolean;
  /** Opens a conversation of the race shown in this panel. */
  onOpen?: ((session: ProjectSession) => void) | undefined;
  onElement: (text: string, label: string) => void;
}) {
  const review = session !== undefined;
  const first = panel ?? (review ? "diff" : "preview");
  const [inner, setInner] = useState<Panel>(first);
  const shown = panel ?? inner;
  const [seen, setSeen] = useState<Set<Panel>>(() => new Set([first]));
  // A controlled panel shown for the first time stays mounted after.
  useEffect(() => {
    setSeen((now) => (now.has(shown) ? now : new Set([...now, shown])));
  }, [shown]);
  const race = useRace(workspaceId, projectId);
  const show = (next: Panel) => {
    clearRace(workspaceId, projectId);
    if (onPanel !== undefined) onPanel(next);
    else setInner(next);
    setSeen((now) => (now.has(next) ? now : new Set([...now, next])));
  };
  return (
    <div className="m-cpa m-code-panels">
      <PanelTabs shown={shown} review={review} tabs={tabs} onShow={show} />
      {race === undefined ? (
        <PaneBody
          workspaceId={workspaceId}
          projectId={projectId}
          session={session}
          running={running}
          shown={shown}
          seen={seen}
          onElement={onElement}
        />
      ) : (
        <RacePanel
          workspaceId={workspaceId}
          projectId={projectId}
          onOpen={onOpen}
        />
      )}
    </div>
  );
}
