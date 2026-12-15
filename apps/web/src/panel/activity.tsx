import type { Panel } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { toolView } from "../chat/tool-view.ts";
import { hourOf, since } from "./clock.ts";
import { Face } from "./face.tsx";
import { openPage, openThread } from "./open.ts";

const pixels = Array.from({ length: 16 }, (_, index) => `pixel-${index}`);

export function Working({ working }: { working: Panel["working"] }) {
  const { t } = useTranslation("panel");
  if (working.length === 0) return null;
  const doing = (tool: string | null) => {
    if (tool === null) return t("thinking");
    if (tool === "writing") return t("writing");
    return toolView({ toolName: tool, summary: "", input: {} }).name;
  };
  return (
    <section>
      <h2 className="panel-heading">{t("working")}</h2>
      {working.map((run) => (
        <button
          key={run.runId}
          type="button"
          className="row panel-row"
          onClick={() => openThread(run)}
        >
          <Face agent={run.agent} />
          <span className="panel-text">
            <b>{run.agent.name}</b>
            <span className="shimmer">
              {doing(run.doing)} · {run.title}
            </span>
          </span>
          <span className="pix" aria-hidden="true">
            {pixels.map((key) => (
              <i key={key} />
            ))}
          </span>
          <span className="panel-when">{since(run.startedAt)}</span>
        </button>
      ))}
    </section>
  );
}

export function Done({ done }: { done: Panel["done"] }) {
  const { t } = useTranslation("panel");
  if (done.length === 0) return null;
  return (
    <section>
      <h2 className="panel-heading">{t("done")}</h2>
      {done.map((run) => (
        <button
          key={run.runId}
          type="button"
          className="row panel-row"
          onClick={() => openThread(run)}
        >
          <Face agent={run.agent} />
          <span className="panel-text">
            <b>{run.agent.name}</b>
            <span>{run.failed ? t("failed", run) : run.title}</span>
          </span>
          <span className="panel-when">{hourOf(run.endedAt)}</span>
        </button>
      ))}
    </section>
  );
}

export function Next({ next }: { next: Panel["next"] }) {
  const { t } = useTranslation("panel");
  if (next === null) return null;
  return (
    <section>
      <h2 className="panel-heading">{t("next")}</h2>
      <button
        type="button"
        className="row panel-row"
        onClick={() =>
          openPage(`/w/${encodeURIComponent(next.workspaceId)}/agenda`)
        }
      >
        <span className="panel-hour">{hourOf(next.start)}</span>
        <span className="panel-text">
          <b>{next.title}</b>
        </span>
      </button>
    </section>
  );
}
