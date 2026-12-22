import type { Project, ProjectSession } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useInbox } from "../chat/composer-inbox.ts";
import { cn } from "../lib/cn.ts";
import { BrowserView } from "../projects/ide/browser-panel.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { ProjectOff } from "./project-off.tsx";
import { SessionDiff } from "./session-diff.tsx";
import { SessionEditor } from "./session-editor.tsx";
import { SessionTerminal } from "./session-terminal.tsx";
import { SetupBanner } from "./setup-banner.tsx";
import { type StageTab, useStageTab } from "./stage-tab.ts";

const icons = {
  files: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  terminal: "M5 7l5 5-5 5M12 18h7",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  back: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
} as const;

function ToolButton({
  label,
  icon,
  pressed,
  onClick,
}: {
  label: string;
  icon: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn("icon-btn", pressed && "bg-raised text-ink")}
    >
      <LineIcon d={icon} className="size-[18px]" />
    </button>
  );
}

/** What one looks at on the left; the tools one works with on the right. */
function StageBar({
  shown,
  review,
  phone,
  full,
  onShow,
  onFull,
}: {
  shown: StageTab;
  /** The changes are a session's. */
  review: boolean;
  phone: boolean;
  full: boolean;
  onShow: (tab: StageTab) => void;
  onFull: () => void;
}) {
  const { t } = useTranslation("projects");
  const views: readonly StageTab[] = review
    ? ["preview", "changes"]
    : ["preview"];
  return (
    <div className="flex h-12 flex-none items-center gap-1 border-line border-b px-3">
      <div className="seg">
        {views.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={shown === tab}
            className={cn(shown === tab && "on")}
            onClick={() => onShow(tab)}
          >
            {t(`code.work.${tab}`)}
          </button>
        ))}
      </div>
      <span className="flex-1" />
      {phone ? null : (
        <>
          {(["files", "terminal"] as const).map((tab) => (
            <ToolButton
              key={tab}
              label={t(`code.work.${tab}`)}
              icon={icons[tab]}
              pressed={shown === tab}
              onClick={() => onShow(tab)}
            />
          ))}
          <ToolButton
            label={t(full ? "code.work.leaveFull" : "code.work.full")}
            icon={full ? icons.back : icons.full}
            pressed={full}
            onClick={onFull}
          />
        </>
      )}
    </div>
  );
}

/** One tab's content: made on its first showing, then kept while hidden. */
function Layer({
  tab,
  shown,
  seen,
  children,
}: {
  tab: StageTab;
  shown: StageTab;
  seen: ReadonlySet<StageTab>;
  children: ReactNode;
}) {
  if (!seen.has(tab)) return null;
  return (
    <div
      className={cn(
        "absolute inset-0 flex flex-col",
        shown !== tab && "hidden",
      )}
    >
      {children}
    </div>
  );
}

/**
 * What a conversation makes, beside it: the project's page, whose elements
 * can be pointed at, what has changed, and the code and shell for who wants
 * them (slice 33, in place of D-222's free panes).
 */
export function Stage({
  workspaceId,
  project,
  session,
  phone = false,
  full = false,
  onFull = () => undefined,
}: {
  workspaceId: string;
  project: Project;
  /** Absent in the project's own conversation: nothing to review there. */
  session: ProjectSession | undefined;
  /** On a phone: the page and the changes only (D-185). */
  phone?: boolean;
  full?: boolean;
  onFull?: () => void;
}) {
  const inbox = useInbox();
  const { shown, seen, choose } = useStageTab(session);
  // Everything here is read in the environment, but for a finished session.
  const off =
    project.state !== "running" &&
    !(shown === "changes" && session?.state !== "active");
  const layer = { shown, seen };
  return (
    <aside className="flex h-full min-h-0 flex-1 flex-col bg-panel">
      <StageBar
        shown={shown}
        review={session !== undefined}
        phone={phone}
        full={full}
        onShow={choose}
        onFull={onFull}
      />
      <SetupBanner workspaceId={workspaceId} project={project} />
      {off ? (
        <ProjectOff workspaceId={workspaceId} projectId={project.id} />
      ) : (
        <div className="relative min-h-0 flex-1">
          <Layer tab="preview" {...layer}>
            <BrowserView
              workspaceId={workspaceId}
              projectId={project.id}
              onElement={(text, label) => inbox?.attach({ label, text })}
            />
          </Layer>
          {session === undefined ? null : (
            <Layer tab="changes" {...layer}>
              <SessionDiff
                workspaceId={workspaceId}
                session={session}
                active={shown === "changes"}
              />
            </Layer>
          )}
          <Layer tab="files" {...layer}>
            <SessionEditor
              workspaceId={workspaceId}
              projectId={project.id}
              folder={session?.path ?? "/workspace"}
            />
          </Layer>
          <Layer tab="terminal" {...layer}>
            <SessionTerminal
              workspaceId={workspaceId}
              projectId={project.id}
              visible={shown === "terminal"}
            />
          </Layer>
        </div>
      )}
    </aside>
  );
}
