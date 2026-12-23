import { useState } from "react";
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
import { PaneGrid } from "./layout/pane-grid.tsx";
import { ToolButtons } from "./layout/tool-buttons.tsx";
import type { PaneLayout } from "./layout/use-pane-layout.ts";
import { usePaneLayout } from "./layout/use-pane-layout.ts";
import { PhoneFrame } from "./phone-code.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import { SessionActions } from "./session-actions.tsx";
import { SessionInbox } from "./session-inbox.tsx";
import { SessionMiddle, sessionOf } from "./session-middle.tsx";
import { SessionPanels } from "./session-panels.tsx";
import type { CodeNav, Target } from "./target.ts";

function SessionBlock({
  workspaceId,
  session,
}: {
  workspaceId: string;
  session: NonNullable<ReturnType<typeof sessionOf>>;
}) {
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === session.cardId,
  );
  return (
    <>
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
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  layout: PaneLayout;
  grid: boolean;
  onGrid: (on: boolean) => void;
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
        <SessionBlock workspaceId={workspaceId} session={session} />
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
  onGrid,
  inbox,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  layout: PaneLayout;
  grid: boolean;
  onGrid: (on: boolean) => void;
  inbox: ReturnType<typeof createComposerInbox>;
}) {
  const { t } = useTranslation("projects");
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
          <div className="m-flx m-code-gridbar">
            <ToolButtons
              tree={layout.tree}
              onTool={(kind) => layout.tool(kind)}
            />
            <span className="m-gr" />
            <button
              type="button"
              className="m-bt m-sm"
              onClick={() => onGrid(false)}
            >
              {t("code.atelier")}
            </button>
          </div>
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
  const { title, sub } = useFrameText(target);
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
          />
        }
      >
        <DesktopBody
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          layout={layout}
          grid={grid}
          onGrid={setGrid}
          inbox={inbox}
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
  if (!desktop) {
    return (
      <PhoneFrame
        workspaceId={workspaceId}
        target={target}
        nav={nav}
        title={title}
        sub={sub}
      />
    );
  }
  return <DesktopFrame workspaceId={workspaceId} target={target} nav={nav} />;
}
