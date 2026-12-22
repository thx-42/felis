import type { Project, ProjectSession } from "@felis/shared";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from "react-resizable-panels";
import {
  ComposerInboxContext,
  createComposerInbox,
} from "../chat/composer-inbox.ts";
import { cn } from "../lib/cn.ts";
import { separatorClass } from "./columns.ts";
import { SessionActions } from "./session-actions.tsx";
import { Stage } from "./stage.tsx";

/** Escape leaves the full screen, as anywhere else. */
function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onEscape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}

type SplitProps = {
  workspaceId: string;
  project: Project;
  session: ProjectSession | undefined;
  chat: ReactNode;
};

/** The conversation on the left, what it makes on the right (slice 33). */
function WideSplit({ workspaceId, project, session, chat }: SplitProps) {
  const panel = usePanelRef();
  const [full, setFull] = useState(false);
  const saved = useDefaultLayout({
    id: "felis-code-work",
    panelIds: ["chat", "stage"],
    storage: localStorage,
  });
  const toggle = () => {
    if (panel.current?.isCollapsed()) panel.current.expand();
    else panel.current?.collapse();
  };
  useEscape(full, toggle);
  return (
    <Group
      orientation="horizontal"
      defaultLayout={saved.defaultLayout}
      onLayoutChanged={(layout, meta) => {
        // The full screen is for now, not for the next conversation.
        if ((layout.chat ?? 0) > 0) saved.onLayoutChanged(layout, meta);
      }}
      className="min-h-0 flex-1"
    >
      <Panel
        id="chat"
        panelRef={panel}
        defaultSize="38"
        minSize="28"
        collapsible
        collapsedSize="0"
        onResize={() => setFull(panel.current?.isCollapsed() ?? false)}
      >
        <div className="flex h-full min-h-0 flex-col">{chat}</div>
      </Panel>
      <Separator className={separatorClass} />
      <Panel id="stage" minSize="35">
        <Stage
          workspaceId={workspaceId}
          project={project}
          session={session}
          full={full}
          onFull={toggle}
        />
      </Panel>
    </Group>
  );
}

/** One at a time on a phone; both stay, so that a pointed element is kept. */
function PhoneSplit({ workspaceId, project, session, chat }: SplitProps) {
  const { t } = useTranslation("projects");
  const [shown, setShown] = useState<"chat" | "result">("chat");
  const [seen, setSeen] = useState(false);
  return (
    <>
      <div className="seg m-2 self-stretch">
        {(["chat", "result"] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            aria-pressed={shown === pane}
            className={cn(
              "min-h-[var(--touch)] flex-1 justify-center",
              shown === pane && "on",
            )}
            onClick={() => {
              setShown(pane);
              if (pane === "result") setSeen(true);
            }}
          >
            {t(`code.work.${pane}`)}
          </button>
        ))}
      </div>
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          shown !== "chat" && "hidden",
        )}
      >
        {chat}
      </div>
      {seen ? (
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            shown !== "result" && "hidden",
          )}
        >
          {session === undefined ? null : (
            <div className="flex flex-none flex-wrap gap-2 px-3 pb-2">
              <SessionActions workspaceId={workspaceId} session={session} />
            </div>
          )}
          <Stage
            workspaceId={workspaceId}
            project={project}
            session={session}
            phone
          />
        </div>
      ) : null}
    </>
  );
}

/** A conversation and what it makes, side by side or one at a time. */
export function WorkSplit({
  phone,
  ...props
}: SplitProps & { phone: boolean }) {
  const [inbox] = useState(createComposerInbox);
  return (
    <ComposerInboxContext.Provider value={inbox}>
      {phone ? <PhoneSplit {...props} /> : <WideSplit {...props} />}
    </ComposerInboxContext.Provider>
  );
}
