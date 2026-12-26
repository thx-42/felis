import type { Project } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCardIndex } from "../board/board-queries.ts";
import {
  ComposerInboxContext,
  createComposerInbox,
} from "../chat/composer-inbox.ts";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { ProjectActions } from "../projects/overview/project-actions.tsx";
import {
  CodeBack,
  SessionLinks,
  StudioTitle,
  useFrameText,
} from "./frame-parts.tsx";
import { GitAccess } from "./git-access.tsx";
import { PaneGrid } from "./layout/pane-grid.tsx";
import { ToolButtons } from "./layout/tool-buttons.tsx";
import type { PaneLayout } from "./layout/use-pane-layout.ts";
import { usePaneLayout } from "./layout/use-pane-layout.ts";
import { PhoneFrame } from "./phone-code.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import { clearRace } from "./race-store.ts";
import { SessionActions } from "./session-actions.tsx";
import { SessionInbox } from "./session-inbox.tsx";
import { SessionMiddle, sessionOf } from "./session-middle.tsx";
import { type Panel, SessionPanels } from "./session-panels.tsx";
import { SessionRunButton } from "./session-run.tsx";
import type { CodeNav, Target } from "./target.ts";

function SessionBlock({
  workspaceId,
  project,
  session,
  onTerminal,
}: {
  workspaceId: string;
  project: Project;
  session: NonNullable<ReturnType<typeof sessionOf>>;
  onTerminal: () => void;
}) {
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === session.cardId,
  );
  return (
    <>
      <SessionRunButton
        workspaceId={workspaceId}
        project={project}
        onTerminal={onTerminal}
      />
      <SessionLinks
        workspaceId={workspaceId}
        session={session}
        cardTitle={card?.title}
      />
      <SessionActions workspaceId={workspaceId} session={session} />
    </>
  );
}

function Actions({
  workspaceId,
  target,
  nav,
  layout,
  grid,
  onGrid,
  onPanel,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  layout: PaneLayout;
  grid: boolean;
  onGrid: (on: boolean) => void;
  onPanel: (panel: Panel | undefined) => void;
}) {
  const { t } = useTranslation("projects");
  const session = sessionOf(target);
  const openTool = (kind: Parameters<PaneLayout["tool"]>[0]) => {
    if (target.view === "overview") nav.onChat(target.project);
    layout.tool(kind);
    onGrid(true);
  };
  const tools = <ToolButtons tree={layout.tree} onTool={openTool} />;
  if (target.view === "overview") {
    return (
      <ProjectActions
        workspaceId={workspaceId}
        project={target.project}
        nav={nav}
        tools={tools}
      />
    );
  }
  return (
    <div className="m-code-actions">
      {tools}
      <button
        type="button"
        className={`m-ig ${grid ? "m-on" : ""}`}
        aria-label={t("code.layout.tools")}
        title={t("code.layout.tools")}
        aria-pressed={grid}
        onClick={() => onGrid(!grid)}
      >
        <Icon name="all" />
      </button>
      {session === undefined ? (
        <ProjectActions
          workspaceId={workspaceId}
          project={target.project}
          nav={nav}
        />
      ) : (
        <SessionBlock
          workspaceId={workspaceId}
          project={target.project}
          session={session}
          onTerminal={() => {
            onGrid(false);
            onPanel("terminal");
          }}
        />
      )}
    </div>
  );
}

function DesktopBody({
  workspaceId,
  target,
  nav,
  layout,
  grid,
  inbox,
  panel,
  onPanel,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  layout: PaneLayout;
  grid: boolean;
  inbox: ReturnType<typeof createComposerInbox>;
  panel: Panel | undefined;
  onPanel: (panel: Panel | undefined) => void;
}) {
  const project = target.project;
  const session = sessionOf(target);
  if (target.view === "overview") {
    return (
      <ProjectOverview workspaceId={workspaceId} project={project} nav={nav} />
    );
  }
  return (
    <div className="m-cde m-code-workspace">
      <SessionInbox
        workspaceId={workspaceId}
        target={target}
        onOpen={nav.onOpen}
        onProject={nav.onProject}
        onChat={nav.onChat}
        onNew={(next) => nav.onNew(next)}
      />
      {grid ? (
        <div className="m-code-gridpane">
          <div className="m-code-gridwrap">
            <PaneGrid
              layout={layout}
              workspaceId={workspaceId}
              project={project}
              session={session}
              target={target}
              nav={nav}
            />
          </div>
        </div>
      ) : (
        <>
          <section className="m-cmn">
            <SessionMiddle
              workspaceId={workspaceId}
              target={target}
              nav={nav}
            />
          </section>
          <SessionPanels
            workspaceId={workspaceId}
            projectId={project.id}
            session={session}
            running={project.state === "running"}
            panel={panel}
            onPanel={onPanel}
            onOpen={nav.onOpen}
            onElement={(text, label) => inbox.attach({ text, label })}
          />
        </>
      )}
    </div>
  );
}

function DesktopFrame({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
}) {
  const layout = usePaneLayout(target.project.id);
  const [grid, setGrid] = useState(false);
  const [inbox] = useState(createComposerInbox);
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  const { title, sub } = useFrameText(target);
  useEffect(() => {
    if (target.view === "overview") return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      if (document.querySelector("dialog[open]") !== null) return;
      const key = event.key.toLowerCase();
      const next = key === "j" ? "terminal" : key === "d" ? "diff" : null;
      if (next === null) return;
      event.preventDefault();
      clearRace(workspaceId, target.project.id);
      setGrid(false);
      setPanel(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, workspaceId]);
  return (
    <ComposerInboxContext.Provider value={inbox}>
      <Studio
        hue={200}
        back={<CodeBack workspaceId={workspaceId} />}
        title={<StudioTitle title={title} sub={sub} />}
        actions={
          <Actions
            workspaceId={workspaceId}
            target={target}
            nav={nav}
            layout={layout}
            grid={grid}
            onGrid={setGrid}
            onPanel={setPanel}
          />
        }
      >
        <DesktopBody
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          layout={layout}
          grid={grid}
          inbox={inbox}
          panel={panel}
          onPanel={setPanel}
        />
      </Studio>
    </ComposerInboxContext.Provider>
  );
}

/** A project or a session in the whole-screen code studio, on computer or phone. */
export function CodeFrame({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
}) {
  const desktop = useDesktop();
  const { title, sub } = useFrameText(target);
  return (
    <>
      {desktop ? (
        <DesktopFrame workspaceId={workspaceId} target={target} nav={nav} />
      ) : (
        <PhoneFrame
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          title={title}
          sub={sub}
        />
      )}
      <GitAccess workspaceId={workspaceId} project={target.project} />
    </>
  );
}
