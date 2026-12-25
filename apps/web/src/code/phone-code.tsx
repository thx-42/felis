import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCardIndex } from "../board/board-queries.ts";
import {
  ComposerInboxContext,
  createComposerInbox,
} from "../chat/composer-inbox.ts";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { Studio } from "../kit/studio.tsx";
import { cn } from "../lib/cn.ts";
import { ProjectActions } from "../projects/overview/project-actions.tsx";
import { CodeBack, SessionLinks, StudioTitle } from "./frame-parts.tsx";
import { ProjectOverview } from "./project-overview.tsx";
import { SessionActions } from "./session-actions.tsx";
import { SessionMiddle, sessionOf } from "./session-middle.tsx";
import { type Panel, SessionPanels } from "./session-panels.tsx";
import { SessionRunButton } from "./session-run.tsx";
import type { CodeNav, Target } from "./target.ts";

type Tab = "file" | "diff" | "preview" | "terminal";

/** The phone keeps the thread and the three panels people open on the go. */
function phonePanels(review: boolean): Tab[] {
  return review ? ["diff", "preview", "terminal"] : ["preview", "terminal"];
}

function PhoneTabs({
  tab,
  review,
  onTab,
}: {
  tab: Tab;
  review: boolean;
  onTab: (tab: Tab) => void;
}) {
  const { t } = useTranslation("projects");
  const tabs: Tab[] = ["file", ...phonePanels(review)];
  return (
    <div className="m-dps m-code-phone-tabs">
      <div className="m-sgm" role="tablist" aria-label={t("code.panels.label")}>
        {tabs.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            aria-selected={tab === one}
            className={cn(tab === one && "m-on")}
            onClick={() => onTab(one)}
          >
            {t(one === "file" ? "code.panels.file" : `code.panels.${one}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

function PhoneActions({
  workspaceId,
  target,
  nav,
  onTerminal,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  onTerminal: () => void;
}) {
  const { t } = useTranslation("projects");
  const [open, setOpen] = useState(false);
  const session = sessionOf(target);
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === session?.cardId,
  );
  if (session === undefined) {
    return (
      <ProjectActions
        workspaceId={workspaceId}
        project={target.project}
        nav={nav}
      />
    );
  }
  return (
    <>
      <SessionRunButton
        workspaceId={workspaceId}
        project={target.project}
        onTerminal={onTerminal}
      />
      <button
        type="button"
        className="m-bt m-go m-sm m-code-gitbtn"
        aria-label={t("code.git.actions")}
        title={t("code.git.actions")}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon name="git" />
      </button>
      {open ? (
        <Sheet title={t("code.git.actions")} onClose={() => setOpen(false)}>
          <div className="m-code-sheetactions">
            <SessionActions workspaceId={workspaceId} session={session} />
            <SessionLinks
              workspaceId={workspaceId}
              session={session}
              cardTitle={card?.title}
            />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

function PhoneBody({
  workspaceId,
  target,
  nav,
  tab,
  panel,
  seenPanel,
  onPick,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  tab: Tab;
  panel: Panel;
  seenPanel: boolean;
  onPick: (tab: Tab) => void;
}) {
  const [inbox] = useState(createComposerInbox);
  const session = sessionOf(target);
  const project = target.project;
  return (
    <ComposerInboxContext.Provider value={inbox}>
      <div className="m-code-phone">
        <PhoneTabs tab={tab} review={session !== undefined} onTab={onPick} />
        <div className="m-code-phone-body">
          <div className={cn("m-code-phone-fil", tab !== "file" && "hidden")}>
            <SessionMiddle
              workspaceId={workspaceId}
              target={target}
              nav={nav}
            />
          </div>
          {seenPanel ? (
            <div
              className={cn("m-code-phone-panel", tab === "file" && "hidden")}
            >
              <SessionPanels
                workspaceId={workspaceId}
                projectId={project.id}
                session={session}
                running={project.state === "running"}
                panel={panel}
                onPanel={(next) =>
                  onPick(
                    next === "diff" || next === "preview" || next === "terminal"
                      ? next
                      : "preview",
                  )
                }
                onOpen={nav.onOpen}
                tabs={false}
                onElement={(text, label) => inbox.attach({ text, label })}
              />
            </div>
          ) : null}
        </div>
      </div>
    </ComposerInboxContext.Provider>
  );
}

/** The studio on a phone: the thread and its panels, one tab at a time. */
export function PhoneFrame({
  workspaceId,
  target,
  nav,
  title,
  sub,
}: {
  workspaceId: string;
  target: Target;
  nav: CodeNav;
  title: string;
  sub: string;
}) {
  const [tab, setTab] = useState<Tab>("file");
  const [panel, setPanel] = useState<Panel>(
    target.view === "session" ? "diff" : "preview",
  );
  const [seenPanel, setSeenPanel] = useState(false);
  const pick = (next: Tab) => {
    setTab(next);
    if (next !== "file") {
      setPanel(next);
      setSeenPanel(true);
    }
  };
  return (
    <Studio
      hue={200}
      back={<CodeBack workspaceId={workspaceId} />}
      title={<StudioTitle title={title} sub={sub} />}
      actions={
        <PhoneActions
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          onTerminal={() => pick("terminal")}
        />
      }
    >
      {target.view === "overview" ? (
        <ProjectOverview
          workspaceId={workspaceId}
          project={target.project}
          nav={nav}
        />
      ) : (
        <PhoneBody
          workspaceId={workspaceId}
          target={target}
          nav={nav}
          tab={tab}
          panel={panel}
          seenPanel={seenPanel}
          onPick={pick}
        />
      )}
    </Studio>
  );
}
