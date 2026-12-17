import { useReactFlow, useViewport } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { Icon } from "./design-icons.tsx";

/** The zoom of the canvas, bottom right; above the tools where both do not fit. */
export function DesignZoom({ nodes }: { nodes: { id: string }[] }) {
  const { t } = useTranslation("artifacts");
  const flow = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="pop pointer-events-auto absolute right-4 bottom-20 z-10 @min-[820px]:bottom-6 flex h-8 items-center gap-0.5 rounded-sm px-1 text-[12.5px] font-medium">
      <button
        type="button"
        className="icon-btn size-6"
        aria-label={t("design.zoomOut")}
        onClick={() => void flow.zoomOut()}
      >
        <Icon name="minus" size={14} />
      </button>
      <span className="num min-w-10 text-center">
        {Math.round(zoom * 100)} %
      </span>
      <button
        type="button"
        className="icon-btn size-6"
        aria-label={t("design.zoomIn")}
        onClick={() => void flow.zoomIn()}
      >
        <Icon name="plus" size={14} />
      </button>
      <button
        type="button"
        className="icon-btn size-6"
        aria-label={t("design.fit")}
        title={t("design.fit")}
        onClick={() => void flow.fitView({ padding: 0.1, nodes })}
      >
        <Icon name="fit" size={14} />
      </button>
    </div>
  );
}
