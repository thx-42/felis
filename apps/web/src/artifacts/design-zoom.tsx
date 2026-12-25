import { useReactFlow, useViewport } from "@xyflow/react";
import { useTranslation } from "react-i18next";
import { Icon } from "./design-icons.tsx";

/** Zoom minus, fit percentage and plus, in the floating toolbar. */
export function DesignZoom({ nodes }: { nodes: { id: string }[] }) {
  const { t } = useTranslation("artifacts");
  const flow = useReactFlow();
  const { zoom } = useViewport();
  return (
    <>
      <button
        type="button"
        className="m-ig"
        aria-label={t("design.zoomOut")}
        title={t("design.zoomOut")}
        onClick={() => void flow.zoomOut()}
      >
        <Icon name="minus" />
      </button>
      <button
        type="button"
        className="m-ig m-zv"
        aria-label={t("design.fit")}
        title={t("design.fit")}
        onClick={() => void flow.fitView({ padding: 0.1, nodes })}
      >
        {Math.round(zoom * 100)} %
      </button>
      <button
        type="button"
        className="m-ig"
        aria-label={t("design.zoomIn")}
        title={t("design.zoomIn")}
        onClick={() => void flow.zoomIn()}
      >
        <Icon name="plus" />
      </button>
    </>
  );
}
