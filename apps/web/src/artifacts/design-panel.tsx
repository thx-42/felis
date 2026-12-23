import type { Canvas } from "@felis/shared";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CodePanel } from "./code-panel.tsx";
import { MoodPanel } from "./design-mood.tsx";
import type { DesignComment, DesignState } from "./design-queries.ts";
import { DesignSide } from "./design-side.tsx";
import { LayersSection, useRemoveKey } from "./layers-section.tsx";
import { PropertiesPanel } from "./properties-panel.tsx";
import type { Previewable } from "./queries.ts";
import { TweaksPanel } from "./tweaks-panel.tsx";
import type { DesignChange, DesignEditor } from "./use-design-editor.ts";
import type { DesignOps } from "./use-design-ops.ts";

const tabs = ["properties", "layers", "code"] as const;
type PanelTab = (typeof tabs)[number];
const tabLabels = {
  properties: "style",
  layers: "layers",
  code: "code",
} as const;

type PanelProps = {
  view: Previewable;
  /** The design as the open page shows it. */
  canvas: Canvas;
  /** Every board's file, of all pages: what an export takes. */
  files: string[];
  comments: DesignComment[];
  editor: DesignEditor;
  design: DesignState | undefined;
  ops: DesignOps;
  editable: boolean;
  titleOf: (file: string) => string;
  save: (change: DesignChange) => void;
};

/** The exposed settings and boards, the picked element's look, or both sides. */
function StyleTab({
  view,
  canvas,
  comments,
  editor,
  design,
  ops,
  editable,
  titleOf,
  save,
}: PanelProps) {
  return (
    <>
      {editor.picked ? (
        <PropertiesPanel
          artifactId={view.artifact.id}
          editor={editor}
          tokens={design?.tokens ?? []}
          titleOf={titleOf}
          save={save}
        />
      ) : (
        <>
          {design ? (
            <>
              <MoodPanel tokens={design.tokens} ops={ops} editable={editable} />
              <TweaksPanel design={design} ops={ops} />
            </>
          ) : null}
          <DesignSide canvas={canvas} comments={comments} titleOf={titleOf} />
        </>
      )}
    </>
  );
}

/** What a tab shows: style, layers, or the code. */
function TabBody({ tab, ...props }: PanelProps & { tab: PanelTab }): ReactNode {
  if (tab === "properties") return <StyleTab {...props} />;
  if (tab === "layers") {
    if (!props.editable || !props.design) return null;
    return (
      <LayersSection
        canvas={props.canvas}
        design={props.design}
        editor={props.editor}
        ops={props.ops}
      />
    );
  }
  return (
    <CodePanel
      artifactId={props.view.artifact.id}
      version={props.view.version}
      boardFile={props.canvas.boards[0]?.file}
      picked={props.editor.picked}
    />
  );
}

/**
 * The right panel: style, layers and code, floating over the canvas, folded
 * away from the header. On a phone it sits under the board.
 */
export function DesignPanel({
  open,
  ...props
}: PanelProps & { open: boolean }) {
  const { t } = useTranslation("artifacts");
  const [tab, setTab] = useState<PanelTab>("properties");
  useRemoveKey(props.editor, props.editable ? props.ops : undefined);
  const pickedId = props.editor.picked?.id;
  useEffect(() => {
    if (pickedId !== undefined) setTab("properties");
  }, [pickedId]);
  return (
    <aside
      aria-label={t("design.panel")}
      className={cn("m-dfp m-mkpanel", !open && "hidden")}
    >
      <span className="m-sgm" role="tablist" aria-label={t("design.panel")}>
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={tab === name ? "m-on" : undefined}
          >
            {t(`design.tab.${tabLabels[name]}`)}
          </button>
        ))}
      </span>
      <div className="m-dfp-body">
        <TabBody tab={tab} {...props} />
      </div>
    </aside>
  );
}
