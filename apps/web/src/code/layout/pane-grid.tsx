import type { Project, ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
} from "react-resizable-panels";
import { CloseIcon } from "../../ui/close-icon.tsx";
import { SetupBanner } from "../setup-banner.tsx";
import type { CodeNav, Target } from "../target.ts";
import { PaneContent } from "./pane-content.tsx";
import { PaneFrame } from "./pane-frame.tsx";
import { leaves, minAlong, type PaneNode } from "./pane-tree.ts";
import type { PaneLayout } from "./use-pane-layout.ts";

type Context = {
  layout: PaneLayout;
  workspaceId: string;
  project: Project;
  session: ProjectSession | undefined;
  target: Target;
  nav: CodeNav;
  count: number;
};

function SplitView({
  node,
  context,
}: {
  node: Extract<PaneNode, { type: "split" }>;
  context: Context;
}) {
  const ids = node.children.map((child) => child.id);
  const saved = useDefaultLayout({
    id: `felis-split-${node.id}`,
    panelIds: ids,
    storage: localStorage,
  });
  const row = node.direction === "row";
  const handle = row ? "w-px" : "h-px";
  return (
    <Group
      key={ids.join()}
      orientation={row ? "horizontal" : "vertical"}
      defaultLayout={saved.defaultLayout}
      onLayoutChanged={saved.onLayoutChanged}
      className="h-full w-full"
    >
      {node.children.flatMap((child, index) => [
        index === 0 ? null : (
          <Separator
            key={`${child.id}-handle`}
            className={`${handle} flex-none bg-line transition-colors hover:bg-accent data-[separator=active]:bg-accent`}
          />
        ),
        <Panel
          key={child.id}
          id={child.id}
          minSize={minAlong(child, node.direction)}
        >
          <NodeView node={child} context={context} />
        </Panel>,
      ])}
    </Group>
  );
}

function NodeView({ node, context }: { node: PaneNode; context: Context }) {
  const { layout, count } = context;
  if (node.type === "split") return <SplitView node={node} context={context} />;
  return (
    <PaneFrame
      paneId={node.id}
      kind={node.kind}
      focused={layout.focus === node.id}
      last={count <= 1}
      onFocus={() => layout.focusOn(node.id)}
      onKind={(kind) => layout.retype(node.id, kind)}
      onSplit={(direction) => layout.split(node.id, direction, "term")}
      onClose={() => layout.close(node.id)}
    >
      <PaneContent
        kind={node.kind}
        workspaceId={context.workspaceId}
        project={context.project}
        session={context.session}
        target={context.target}
        nav={context.nav}
      />
    </PaneFrame>
  );
}

/** The panes of a project: cut, retyped, closed and dragged as the human likes. */
export function PaneGrid(props: Omit<Context, "count">) {
  const { t } = useTranslation("projects");
  const { layout } = props;
  const notice = layout.notice;
  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-auto">
      <SetupBanner workspaceId={props.workspaceId} project={props.project} />
      <div className="min-h-0 flex-1">
        <NodeView
          node={layout.tree}
          context={{ ...props, count: leaves(layout.tree).length }}
        />
      </div>
      {notice === undefined ? null : (
        <div
          role="status"
          className="pop absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 px-3.5 py-2 text-sm text-ink-2"
        >
          <span>
            {notice.type === "tooSmall"
              ? t("code.layout.tooSmall")
              : t("code.layout.replaced", {
                  from: t(`code.layout.kind.${notice.from}`),
                  to: t(`code.layout.kind.${notice.to}`),
                })}
          </span>
          <button
            type="button"
            className="icon-btn size-6"
            aria-label={t("code.layout.dismiss")}
            onClick={layout.dismiss}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
