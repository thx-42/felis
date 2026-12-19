import type { ReactNode } from "react";
import { useState } from "react";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  type usePanelRef,
} from "react-resizable-panels";
import {
  ComposerInboxContext,
  createComposerInbox,
} from "../chat/composer-inbox.ts";
import { CodeMain } from "./code-main.tsx";
import { PaneGrid } from "./layout/pane-grid.tsx";
import type { PaneLayout } from "./layout/use-pane-layout.ts";
import { SessionInbox } from "./session-inbox.tsx";
import type { CodeNav, Target } from "./target.ts";

const handle =
  "w-px flex-none bg-line transition-colors hover:bg-accent data-[separator=active]:bg-accent";

/**
 * The resizable columns, the layout kept between visits: the conversations on
 * the left; beside a conversation, panes the human cuts as they like (D-222).
 * Lists and figures take the whole middle.
 */
export function CodePanels({
  workspaceId,
  target,
  inboxPanel,
  layout,
  nav,
  tools,
  onFold,
}: {
  workspaceId: string;
  target: Target | undefined;
  inboxPanel: ReturnType<typeof usePanelRef>;
  layout: PaneLayout;
  nav: CodeNav;
  tools?: ReactNode | undefined;
  onFold?: (() => void) | undefined;
}) {
  const [inbox] = useState(createComposerInbox);
  const saved = useDefaultLayout({
    id: "felis-code-space",
    panelIds: ["inbox", "session"],
    storage: localStorage,
  });
  const grid =
    target === undefined || target.view === "overview" ? undefined : target;
  return (
    <ComposerInboxContext.Provider value={inbox}>
      <Group
        orientation="horizontal"
        defaultLayout={saved.defaultLayout}
        onLayoutChanged={saved.onLayoutChanged}
        className="min-h-0 flex-1"
      >
        <Panel
          id="inbox"
          panelRef={inboxPanel}
          defaultSize="20"
          minSize="14"
          maxSize="35"
          collapsible
          collapsedSize="0"
        >
          <SessionInbox workspaceId={workspaceId} target={target} {...nav} />
        </Panel>
        <Separator className={handle} />
        <Panel id="session" minSize="25">
          {grid === undefined ? (
            <CodeMain
              workspaceId={workspaceId}
              target={target}
              nav={nav}
              tools={tools}
              onFold={onFold}
            />
          ) : (
            <PaneGrid
              layout={layout}
              workspaceId={workspaceId}
              project={grid.project}
              session={grid.session}
              target={grid}
              nav={nav}
            />
          )}
        </Panel>
      </Group>
    </ComposerInboxContext.Provider>
  );
}
