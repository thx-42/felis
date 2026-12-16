import type { Canvas } from "@felis/shared";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CodePanel } from "./code-panel.tsx";
import type { DesignComment, DesignState } from "./design-queries.ts";
import { DesignSide } from "./design-side.tsx";
import { LayersSection, useRemoveKey } from "./layers-section.tsx";
import { PropertiesPanel } from "./properties-panel.tsx";
import type { Previewable } from "./queries.ts";
import { TweaksPanel } from "./tweaks-panel.tsx";
import type { DesignChange, DesignEditor } from "./use-design-editor.ts";
import type { DesignOps } from "./use-design-ops.ts";

const tabs = ["properties", "settings", "code"] as const;
type PanelTab = (typeof tabs)[number];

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

/** The layers, then what is picked to change by hand; or the boards and comments. */
function Properties({
  view,
  canvas,
  comments,
  editor,
  design,
  ops,
  editable,
  titleOf,
  save,
}: PanelProps): ReactNode {
  const { t } = useTranslation("artifacts");
  return (
    <>
      {editable ? (
        <LayersSection
          canvas={canvas}
          design={design}
          editor={editor}
          ops={ops}
        />
      ) : null}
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
          <p className="t3 px-3 pt-3 text-[13px]">
            {t("design.nothingSelected")}
          </p>
          <DesignSide canvas={canvas} comments={comments} titleOf={titleOf} />
        </>
      )}
    </>
  );
}

/** What a tab shows: properties, the design's settings, or the code. */
function TabBody({ tab, ...props }: PanelProps & { tab: PanelTab }) {
  if (tab === "properties") return <Properties {...props} />;
  if (tab === "settings") {
    return props.design ? (
      <TweaksPanel design={props.design} ops={props.ops} />
    ) : null;
  }
  return (
    <CodePanel
      artifactId={props.view.artifact.id}
      title={props.view.artifact.title}
      version={props.view.version}
      boardFile={props.canvas.boards[0]?.file}
      boards={props.files}
      picked={props.editor.picked}
      png={props.editor.png}
    />
  );
}

/**
 * The right panel: properties, settings and code, as tabs. On a phone it
 * covers the bottom half of the canvas, once opened from the header.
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
    <div
      className={cn(
        "flex w-64 flex-none flex-col overflow-hidden border-l border-line bg-panel lg:w-[300px]",
        "max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:h-1/2 max-md:w-full max-md:border-t max-md:border-l-0",
        !open && "max-md:hidden",
      )}
    >
      <div className="flex-none p-2 px-3">
        <div className="seg flex w-full">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
              className={cn("flex-1 justify-center", tab === name && "on")}
            >
              {t(`design.tab.${name}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <TabBody tab={tab} {...props} />
      </div>
    </div>
  );
}
